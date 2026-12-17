'use strict';

const express = require('express');
const { executeProcedure } = require('../../shared/db/procedureClient');
const { dbContext } = require('../../shared/utils/requestContext');
const { toIso } = require('../../shared/utils/mappers');

async function getSummary(ctx) {
  const { recordsets } = await executeProcedure('MobileCode_Dashboard_GetSummarysp', [], ctx);
  const counts = (recordsets[0] && recordsets[0][0]) || {};
  const recent = recordsets[1] || [];
  return {
    counts: {
      projects: counts.ProjectCount ?? 0,
      activeProjects: counts.ActiveProjectCount ?? 0,
      screens: counts.ScreenCount ?? 0,
      dataSources: counts.DataSourceCount ?? 0, // registered gateway operations (Phase 3)
      builds: null, // builds arrive in Phase 6
    },
    recentProjects: recent.map((row) => ({
      projectId: row.ProjectID,
      projectName: row.ProjectName,
      currentVersion: row.CurrentVersion,
      status: row.Status,
      screenCount: row.ScreenCount ?? 0,
      lastUpdated: toIso(row.LastUpdated),
    })),
  };
}

const router = express.Router();

/** GET /api/dashboard/summary */
router.get('/summary', async (req, res) => {
  if (req.user.role !== 'Admin') return res.json({counts:{projects:0,activeProjects:0,screens:0,dataSources:0,builds:null},recentProjects:[]});
  res.json(await getSummary(dbContext(req)));
});

module.exports = router;
