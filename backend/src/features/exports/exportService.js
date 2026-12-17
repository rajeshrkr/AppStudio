'use strict';

const { generateProject, buildZip, GenerationError, GENERATOR_VERSION } = require('rnlcs-generator');
const { AppError } = require('../../shared/errors/AppError');
const { getProjectDesignData } = require('../designs/designService');
const { recordAudit } = require('../audit/auditService');
const { checkDesignComponents } = require('../components/componentPolicy');
const codeChanges = require('../codeChanges/codeChangeService');

function runGenerator(input) {
  try {
    return generateProject(input);
  } catch (err) {
    if (err instanceof GenerationError) throw AppError.badRequest(err.message, err.details);
    throw err;
  }
}

/** Dry run: reports whether the project can be generated, without producing a ZIP. */
async function checkExport(projectId, ctx, projectVersionId = null) {
  const input = await getProjectDesignData(projectId, ctx, projectVersionId);
  try {
    const violations=input.screens.flatMap(s=>s.design?checkDesignComponents(s.design,input.approvedComponents,`/screens/${s.screenId}`):[]);
    if(violations.length)return {canExport:false,errors:violations,warnings:[],fromSnapshot:Boolean(projectVersionId),generatorVersion:GENERATOR_VERSION};
    const r = generateProject(input);
    return {
      canExport: true,
      errors: [],
      warnings: r.warnings,
      fileName: r.fileName,
      checksum: r.checksum,
      screens: r.manifest.screens,
      projectVersion: r.manifest.project.projectVersion,
      fromSnapshot: Boolean(projectVersionId),
      generatorVersion: GENERATOR_VERSION,
    };
  } catch (err) {
    if (!(err instanceof GenerationError)) throw err;
    return { canExport: false, errors: err.details, warnings: [], fromSnapshot: Boolean(projectVersionId), generatorVersion: GENERATOR_VERSION };
  }
}

/** The generated app of the current designs (no ZIP, no audit): compared with uploaded code changes. */
async function generateCurrent(projectId, ctx) {
  return runGenerator(await getProjectDesignData(projectId, ctx, null));
}

/**
 * Generates the versioned Expo project ZIP (FR-GEN-003/004) and audits the attempt (FR-GEN-007).
 * options.codeChanges (the project's code changes, see features/codeChanges), for the current designs only:
 *   'download'           the current changes; a conflicting file keeps the Studio's version (CODE_CHANGES.md says so)
 *   { setId, mode: 'build' }  a build request's changes; any conflict stops the build
 *   omitted              the generated app only
 */
async function exportProject(projectId, user, ctx, projectVersionId = null, options = {}) {
  const input = await getProjectDesignData(projectId, ctx, projectVersionId);
  const violations=input.screens.flatMap(s=>s.design?checkDesignComponents(s.design,input.approvedComponents,`/screens/${s.screenId}`):[]);
  if(violations.length)throw AppError.badRequest('Export blocked: screen contains unapproved components.',violations);
  const auditBase = {
    module: 'Generation',
    action: 'Export',
    userName: user.userName,
    entityType: 'Project',
    entityId: projectId,
    projectId,
    clientIp: ctx.clientIp,
  };
  let result;
  try {
    result = runGenerator(input);
  } catch (err) {
    await recordAudit({ ...auditBase, outcome: 'Failure', details: { generatorVersion: GENERATOR_VERSION, errorCount: (err.details || []).length } }, ctx);
    throw err;
  }
  let changes = null;
  if (options.codeChanges && !projectVersionId) {
    const build = typeof options.codeChanges === 'object';
    if (!build || options.codeChanges.setId) {
      const loaded = await codeChanges.getSet(projectId, ctx, build ? options.codeChanges.setId : null);
      if (build && !loaded) throw new AppError(409, 'CODE_CHANGES_MISSING', 'The code changes of this build request were not found.');
      if (loaded) changes = await codeChanges.applyToResult(result, loaded, build ? 'build' : 'download');
    }
  }
  const buffer = await buildZip(result);
  await recordAudit(
    {
      ...auditBase,
      details: {
        generatorVersion: GENERATOR_VERSION,
        projectVersion: result.manifest.project.projectVersion,
        source: projectVersionId ? `snapshot:${projectVersionId}` : 'current',
        checksum: result.checksum,
        screens: result.manifest.screens.map((s) => `${s.screenId}:v${s.designVersionNo}`).join(','),
        ...(changes ? { codeChangeSet: changes.setId, codeChangeFiles: changes.applied.length, codeChangePackages: changes.packages.length, codeChangeSkipped: changes.skipped.length } : {}),
      },
    },
    ctx,
  );
  return { buffer, fileName: result.fileName, checksum: result.checksum, warnings: result.warnings, codeChanges: changes };
}

module.exports = { checkExport, exportProject, generateCurrent };
