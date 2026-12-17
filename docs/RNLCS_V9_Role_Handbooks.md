# RNLCS V9 Role Handbooks

Integrated Help & Training > Role Handbook. Each authenticated role opens its own HTML document.

- Developer: `Studio/public/guides/developer.html`
- Project Manager: `Studio/public/guides/project-manager.html`
- Admin: `Studio/public/guides/admin.html`

The guides are static HTML, searchable by chapter, and can be maintained independently. The Studio menu route is `/help-center`. The role determines which guide is embedded.

**Security note:** Static HTML in `public` is not confidential and can be requested by URL. This menu is role-aware, but do not place secrets or restricted internal data in these files. If strict document-level access is required, serve them through authenticated backend endpoints instead.

This update adds documentation and menu integration only; it does not change SQL, runtime API execution or monitoring.
