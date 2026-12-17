-- RNLCS V9 CONSOLIDATED BASE: 02_MobileCode_Base_StoredProcedures.sql
-- Review database-specific dependencies and apply in a staging environment first.


-- SOURCE: database/functions/001_MobileCode_fn_GetNextVersion.sql
/* Returns the next semantic version (Major.Minor.Patch) for a bump type. */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER FUNCTION MobileCode_fn_GetNextVersion
(
    @CurrentVersion NVARCHAR(20),
    @BumpType       NVARCHAR(10)   -- Major | Minor | Patch
)
RETURNS NVARCHAR(20)
AS
BEGIN
    DECLARE @Major INT = ISNULL(TRY_CONVERT(INT, PARSENAME(@CurrentVersion, 3)), 0);
    DECLARE @Minor INT = ISNULL(TRY_CONVERT(INT, PARSENAME(@CurrentVersion, 2)), 0);
    DECLARE @Patch INT = ISNULL(TRY_CONVERT(INT, PARSENAME(@CurrentVersion, 1)), 0);

    IF @BumpType = N'Major'
        SELECT @Major = @Major + 1, @Minor = 0, @Patch = 0;
    ELSE IF @BumpType = N'Minor'
        SELECT @Minor = @Minor + 1, @Patch = 0;
    ELSE
        SET @Patch = @Patch + 1;

    RETURN CONCAT(@Major, N'.', @Minor, N'.', @Patch);
END
GO

GO


-- SOURCE: database/views/001_MobileCode_vw_ProjectSummary.sql
/* Active (non-deleted) projects with their screen count and app settings. */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER VIEW MobileCode_vw_ProjectSummary
AS
SELECT  p.ProjectID,
        p.ProjectName,
        p.Description,
        p.CurrentVersion,
        p.Status,
        p.AppDisplayName,
        p.ExpoSlug,
        p.AndroidPackage,
        p.ApiBaseUrlDev,
        p.ApiBaseUrlTest,
        p.ApiBaseUrlProd,
        p.ThemePrimaryColor,
        p.CreatedBy,
        p.CreatedDate,
        p.UpdatedBy,
        COALESCE(p.UpdatedDate, p.CreatedDate) AS LastUpdated,
        p.RowVer,
        ( SELECT COUNT(1)
          FROM MobileCode_Screen s
          WHERE s.ProjectID = p.ProjectID AND s.IsDeleted = 0 ) AS ScreenCount
FROM MobileCode_Project p
WHERE p.IsDeleted = 0;
GO

GO


-- SOURCE: database/sps/010_MobileCode_Health_AuditLog.sql
/* =====================================================================
   Health check and audit log stored procedures (Rules 02, 07)
   Error number convention used by all MobileCode_ procedures:
     50400 = validation failure   -> HTTP 400
     50404 = entity not found     -> HTTP 404
     50409 = conflict/concurrency -> HTTP 409
   ===================================================================== */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_Health_Checksp
AS
BEGIN
    SET NOCOUNT ON;
    SELECT CAST(1 AS BIT) AS IsHealthy,
           DB_NAME()       AS DatabaseName,
           SYSUTCDATETIME() AS ServerTimeUtc;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_AuditLog_Insertsp
    @ModuleName    NVARCHAR(50),
    @ActionName    NVARCHAR(50),
    @UserName      NVARCHAR(100)  = NULL,
    @CorrelationID NVARCHAR(64)   = NULL,
    @EntityType    NVARCHAR(50)   = NULL,
    @EntityID      NVARCHAR(50)   = NULL,
    @ProjectID     INT            = NULL,
    @Outcome       NVARCHAR(20)   = N'Success',
    @Details       NVARCHAR(4000) = NULL,
    @ClientIP      NVARCHAR(64)   = NULL,
    @ReturnId      BIT            = 0
AS
BEGIN
    SET NOCOUNT ON;

    IF @ModuleName IS NULL OR @ActionName IS NULL
        THROW 50400, N'Audit module and action are required.', 1;

    IF @Outcome NOT IN (N'Success', N'Failure', N'Denied')
        SET @Outcome = N'Failure';

    INSERT INTO MobileCode_AuditLog
        (CorrelationID, UserName, ModuleName, ActionName, EntityType, EntityID, ProjectID, Outcome, Details, ClientIP)
    VALUES
        (@CorrelationID, @UserName, @ModuleName, @ActionName, @EntityType, @EntityID, @ProjectID, @Outcome, @Details, @ClientIP);

    -- No result set by default: this procedure is EXECuted inside other procedures (Project_Createsp,
    -- Screen_Createsp, design save, ...). An extra result set there arrives BEFORE the caller's own row,
    -- so the backend read { AuditID } instead of the project/screen (e.g. /projects/undefined after create).
    IF @ReturnId = 1
        SELECT CAST(SCOPE_IDENTITY() AS BIGINT) AS AuditID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_AuditLog_Listsp
    @ProjectID  INT           = NULL,
    @ModuleName NVARCHAR(50)  = NULL,
    @UserName   NVARCHAR(100) = NULL,
    @Search     NVARCHAR(100) = NULL,
    @FromDate   DATETIME2(3)  = NULL,
    @ToDate     DATETIME2(3)  = NULL,
    @PageNumber INT           = 1,
    @PageSize   INT           = 25
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @Search = NULLIF(LTRIM(RTRIM(@Search)), N'');

    SELECT  a.AuditID,
            a.CorrelationID,
            a.UserName,
            a.ModuleName,
            a.ActionName,
            a.EntityType,
            a.EntityID,
            a.ProjectID,
            p.ProjectName,
            a.Outcome,
            a.Details,
            a.CreatedDate,
            COUNT(1) OVER () AS TotalCount
    FROM MobileCode_AuditLog a
    LEFT JOIN MobileCode_Project p ON p.ProjectID = a.ProjectID
    WHERE (@ProjectID  IS NULL OR a.ProjectID  = @ProjectID)
      AND (@ModuleName IS NULL OR a.ModuleName = @ModuleName)
      AND (@UserName   IS NULL OR a.UserName   = @UserName)
      AND (@FromDate   IS NULL OR a.CreatedDate >= @FromDate)
      AND (@ToDate     IS NULL OR a.CreatedDate <  @ToDate)
      AND (@Search IS NULL
           OR a.ActionName LIKE N'%' + @Search + N'%'
           OR a.EntityID   LIKE N'%' + @Search + N'%'
           OR a.Details    LIKE N'%' + @Search + N'%'
           OR a.CorrelationID = @Search)
    ORDER BY a.CreatedDate DESC, a.AuditID DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END
GO

GO


-- SOURCE: database/sps/020_MobileCode_User.sql
/* Interim Studio login procedures (authentication provider is an open decision; see PROJECT_STATUS D-01). */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_User_GetByUserNamesp
    @UserName NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT UserID, UserName, DisplayName, PasswordHash, RoleName, IsActive, LastLoginDate
    FROM MobileCode_User
    WHERE UserName = @UserName;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_User_Createsp
    @UserName     NVARCHAR(100),
    @DisplayName  NVARCHAR(150),
    @PasswordHash NVARCHAR(255),
    @RoleName     NVARCHAR(50)  = N'Developer',
    @CreatedBy    NVARCHAR(100) = N'system'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @UserName = LTRIM(RTRIM(@UserName));
    IF @UserName IS NULL OR @UserName = N''
        THROW 50400, N'User name is required.', 1;
    IF @RoleName NOT IN (N'Developer', N'Project Manager', N'Admin')
        THROW 50400, N'Role must be Developer, Project Manager or Admin.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_User WHERE UserName = @UserName)
        THROW 50409, N'A user with this user name already exists.', 1;

    DECLARE @UserID INT;
    BEGIN TRANSACTION;
        INSERT INTO MobileCode_User (UserName, DisplayName, PasswordHash, RoleName, CreatedBy)
        VALUES (@UserName, @DisplayName, @PasswordHash, @RoleName, @CreatedBy);
        SET @UserID = CAST(SCOPE_IDENTITY() AS INT);

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Users', @ActionName = N'Create', @UserName = @CreatedBy,
             @EntityType = N'User', @EntityID = @UserName;
    COMMIT TRANSACTION;

    SELECT UserID, UserName, DisplayName, RoleName, IsActive
    FROM MobileCode_User WHERE UserID = @UserID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_User_UpdateLastLoginsp
    @UserID INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE MobileCode_User
    SET LastLoginDate = SYSUTCDATETIME()
    WHERE UserID = @UserID;
END
GO

GO


-- SOURCE: database/sps/030_MobileCode_Project.sql
/* Project metadata procedures. Writes audit inside the same transaction (Rule 07). */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_Project_Listsp
    @Search     NVARCHAR(100) = NULL,
    @Status     NVARCHAR(20)  = NULL,
    @PageNumber INT           = 1,
    @PageSize   INT           = 10,
    @UserID INT = NULL,
    @RoleName NVARCHAR(50) = N'Admin'
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 10;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @Search = NULLIF(LTRIM(RTRIM(@Search)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');

    SELECT  ProjectID, ProjectName, Description, CurrentVersion, Status,
            CreatedBy, CreatedDate, UpdatedBy, LastUpdated, ScreenCount, RowVer,
            COUNT(1) OVER () AS TotalCount
    FROM MobileCode_vw_ProjectSummary
    WHERE (@Status IS NULL OR Status = @Status)
      AND (@RoleName = N'Admin' OR EXISTS (SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID = MobileCode_vw_ProjectSummary.ProjectID AND pm.UserID = @UserID))
      AND (@Search IS NULL
           OR ProjectName LIKE N'%' + @Search + N'%'
           OR Description LIKE N'%' + @Search + N'%'
           OR CAST(ProjectID AS NVARCHAR(20)) = @Search)
    ORDER BY ProjectID
    OFFSET (@PageNumber - 1) * @PageSize ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Project_GetByIdsp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_vw_ProjectSummary WHERE ProjectID = @ProjectID)
        THROW 50404, N'Project not found.', 1;

    SELECT  ProjectID, ProjectName, Description, CurrentVersion, Status,
            AppDisplayName, ExpoSlug, AndroidPackage, ApiBaseUrlDev, ApiBaseUrlTest, ApiBaseUrlProd, ThemePrimaryColor,
            CreatedBy, CreatedDate, UpdatedBy, LastUpdated, ScreenCount, RowVer
    FROM MobileCode_vw_ProjectSummary
    WHERE ProjectID = @ProjectID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Project_Createsp
    @ProjectName   NVARCHAR(150),
    @Description   NVARCHAR(1000) = NULL,
    @Status        NVARCHAR(20)   = N'Draft',
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64)   = NULL,
    @ClientIP      NVARCHAR(64)   = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @ProjectName = LTRIM(RTRIM(@ProjectName));
    SET @Description = NULLIF(LTRIM(RTRIM(@Description)), N'');

    IF @ProjectName IS NULL OR @ProjectName = N''
        THROW 50400, N'Project name is required.', 1;
    IF @Status IS NULL OR @Status NOT IN (N'Draft', N'Active', N'Inactive')
        THROW 50400, N'Status must be Draft, Active or Inactive.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectName = @ProjectName AND IsDeleted = 0)
        THROW 50409, N'A project with this name already exists.', 1;

    DECLARE @ProjectID INT;
    DECLARE @InitialVersion NVARCHAR(20) = N'0.1.0';
    DECLARE @Details NVARCHAR(4000) =
        (SELECT @ProjectName AS projectName, @Status AS status FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    BEGIN TRANSACTION;
        INSERT INTO MobileCode_Project (ProjectName, Description, CurrentVersion, Status, CreatedBy)
        VALUES (@ProjectName, @Description, @InitialVersion, @Status, @UserName);
        SET @ProjectID = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO MobileCode_ProjectVersion (ProjectID, VersionNumber, ReleaseNotes, CreatedBy)
        VALUES (@ProjectID, @InitialVersion, N'Initial version', @UserName);

        DECLARE @InitialVersionID INT = CAST(SCOPE_IDENTITY() AS INT);
        EXEC MobileCode_ProjectVersion_Snapshotsp @ProjectID = @ProjectID, @ProjectVersionID = @InitialVersionID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Projects', @ActionName = N'Create', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Project',
             @EntityID = @ProjectID, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_Project_GetByIdsp @ProjectID = @ProjectID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Project_Updatesp
    @ProjectID     INT,
    @ProjectName   NVARCHAR(150),
    @Description   NVARCHAR(1000) = NULL,
    @Status        NVARCHAR(20),
    @RowVer        BINARY(8)      = NULL,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64)   = NULL,
    @ClientIP      NVARCHAR(64)   = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @ProjectName = LTRIM(RTRIM(@ProjectName));
    SET @Description = NULLIF(LTRIM(RTRIM(@Description)), N'');

    IF NOT EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;
    IF @ProjectName IS NULL OR @ProjectName = N''
        THROW 50400, N'Project name is required.', 1;
    IF @Status IS NULL OR @Status NOT IN (N'Draft', N'Active', N'Inactive')
        THROW 50400, N'Status must be Draft, Active or Inactive.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_Project
               WHERE ProjectName = @ProjectName AND IsDeleted = 0 AND ProjectID <> @ProjectID)
        THROW 50409, N'A project with this name already exists.', 1;

    DECLARE @Details NVARCHAR(4000) =
        (SELECT @ProjectName AS projectName, @Status AS status FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    BEGIN TRANSACTION;
        UPDATE MobileCode_Project
        SET ProjectName = @ProjectName,
            Description = @Description,
            Status      = @Status,
            UpdatedBy   = @UserName,
            UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID
          AND IsDeleted = 0
          AND (@RowVer IS NULL OR RowVer = @RowVer);

        IF @@ROWCOUNT = 0
            THROW 50409, N'This project was changed by another user. Reload it and try again.', 1;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Projects', @ActionName = N'Update', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Project',
             @EntityID = @ProjectID, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_Project_GetByIdsp @ProjectID = @ProjectID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Project_Deletesp
    @ProjectID     INT,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64) = NULL,
    @ClientIP      NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;

    BEGIN TRANSACTION;
        UPDATE MobileCode_Screen
        SET IsDeleted = 1, UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID AND IsDeleted = 0;

        UPDATE MobileCode_Project
        SET IsDeleted = 1, UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Projects', @ActionName = N'Delete', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Project',
             @EntityID = @ProjectID, @ProjectID = @ProjectID, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    SELECT @ProjectID AS ProjectID, CAST(1 AS BIT) AS IsDeleted;
END
GO

GO


-- SOURCE: database/sps/040_MobileCode_ProjectVersion.sql
/* Project version history procedures. */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/* Records the snapshot for a project version (FR-SCR-004): settings + every live screen's design version.
   Called inside the creating transaction by MobileCode_Project_Createsp and MobileCode_ProjectVersion_Createsp. */
CREATE OR ALTER PROCEDURE MobileCode_ProjectVersion_Snapshotsp
    @ProjectID        INT,
    @ProjectVersionID INT
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE MobileCode_ProjectVersion
    SET SettingsJson =
        (SELECT p.ProjectName AS projectName, p.AppDisplayName AS appDisplayName, p.ExpoSlug AS expoSlug,
                p.AndroidPackage AS androidPackage, p.ApiBaseUrlDev AS apiBaseUrlDev, p.ApiBaseUrlTest AS apiBaseUrlTest, p.ApiBaseUrlProd AS apiBaseUrlProd,
                p.ThemePrimaryColor AS themePrimaryColor
         FROM MobileCode_Project p
         WHERE p.ProjectID = @ProjectID
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES)
    WHERE ProjectVersionID = @ProjectVersionID;

    INSERT INTO MobileCode_ProjectVersionScreen (ProjectVersionID, ScreenID, ScreenName, ScreenStatus, DesignVersionNo)
    SELECT @ProjectVersionID, s.ScreenID, s.ScreenName, s.Status, s.CurrentDesignVersionNo
    FROM MobileCode_Screen s
    WHERE s.ProjectID = @ProjectID AND s.IsDeleted = 0;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ProjectVersion_Listsp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;

    SELECT  v.ProjectVersionID, v.ProjectID, v.VersionNumber, v.ReleaseNotes, v.CreatedBy, v.CreatedDate,
            CAST(CASE WHEN v.VersionNumber = p.CurrentVersion THEN 1 ELSE 0 END AS BIT) AS IsCurrent,
            CAST(CASE WHEN v.SettingsJson IS NULL THEN 0 ELSE 1 END AS BIT) AS HasSnapshot,
            (SELECT COUNT(1) FROM MobileCode_ProjectVersionScreen vs WHERE vs.ProjectVersionID = v.ProjectVersionID) AS SnapshotScreenCount,
            (SELECT COUNT(1) FROM MobileCode_ProjectVersionScreen vs WHERE vs.ProjectVersionID = v.ProjectVersionID AND vs.DesignVersionNo IS NOT NULL) AS SnapshotDesignCount
    FROM MobileCode_ProjectVersion v
    INNER JOIN MobileCode_Project p ON p.ProjectID = v.ProjectID
    WHERE v.ProjectID = @ProjectID
    ORDER BY v.CreatedDate DESC, v.ProjectVersionID DESC;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ProjectVersion_Createsp
    @ProjectID     INT,
    @BumpType      NVARCHAR(10),
    @ReleaseNotes  NVARCHAR(1000) = NULL,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64)   = NULL,
    @ClientIP      NVARCHAR(64)   = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @BumpType IS NULL OR @BumpType NOT IN (N'Major', N'Minor', N'Patch')
        THROW 50400, N'Version type must be Major, Minor or Patch.', 1;

    DECLARE @CurrentVersion NVARCHAR(20), @NextVersion NVARCHAR(20), @ProjectVersionID INT;

    BEGIN TRANSACTION;
        SELECT @CurrentVersion = CurrentVersion
        FROM MobileCode_Project WITH (UPDLOCK, HOLDLOCK)
        WHERE ProjectID = @ProjectID AND IsDeleted = 0;

        IF @CurrentVersion IS NULL
            THROW 50404, N'Project not found.', 1;

        SET @NextVersion = MobileCode_fn_GetNextVersion(@CurrentVersion, @BumpType);

        INSERT INTO MobileCode_ProjectVersion (ProjectID, VersionNumber, ReleaseNotes, CreatedBy)
        VALUES (@ProjectID, @NextVersion, NULLIF(LTRIM(RTRIM(@ReleaseNotes)), N''), @UserName);
        SET @ProjectVersionID = CAST(SCOPE_IDENTITY() AS INT);

        UPDATE MobileCode_Project
        SET CurrentVersion = @NextVersion, UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        EXEC MobileCode_ProjectVersion_Snapshotsp @ProjectID = @ProjectID, @ProjectVersionID = @ProjectVersionID;

        DECLARE @Details NVARCHAR(4000) =
            (SELECT @CurrentVersion AS fromVersion, @NextVersion AS toVersion, @BumpType AS bumpType
             FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Versions', @ActionName = N'Create', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'ProjectVersion',
             @EntityID = @NextVersion, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    SELECT v.ProjectVersionID, v.ProjectID, v.VersionNumber, v.ReleaseNotes, v.CreatedBy, v.CreatedDate,
           CAST(1 AS BIT) AS IsCurrent, CAST(1 AS BIT) AS HasSnapshot,
           (SELECT COUNT(1) FROM MobileCode_ProjectVersionScreen vs WHERE vs.ProjectVersionID = v.ProjectVersionID) AS SnapshotScreenCount,
           (SELECT COUNT(1) FROM MobileCode_ProjectVersionScreen vs WHERE vs.ProjectVersionID = v.ProjectVersionID AND vs.DesignVersionNo IS NOT NULL) AS SnapshotDesignCount
    FROM MobileCode_ProjectVersion v
    WHERE v.ProjectVersionID = @ProjectVersionID;
END
GO

/* Snapshot contents of one project version (FR-SCR-004). */
CREATE OR ALTER PROCEDURE MobileCode_ProjectVersion_GetSnapshotsp
    @ProjectID        INT,
    @ProjectVersionID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1
                   FROM MobileCode_ProjectVersion v
                   INNER JOIN MobileCode_Project p ON p.ProjectID = v.ProjectID AND p.IsDeleted = 0
                   WHERE v.ProjectVersionID = @ProjectVersionID AND v.ProjectID = @ProjectID)
        THROW 50404, N'Project version not found.', 1;

    SELECT ProjectVersionID, VersionNumber, SettingsJson, CreatedBy, CreatedDate
    FROM MobileCode_ProjectVersion
    WHERE ProjectVersionID = @ProjectVersionID;

    SELECT vs.ScreenID, vs.ScreenName, vs.ScreenStatus, vs.DesignVersionNo
    FROM MobileCode_ProjectVersionScreen vs
    WHERE vs.ProjectVersionID = @ProjectVersionID
    ORDER BY vs.ScreenID;
END
GO

GO


-- SOURCE: database/sps/050_MobileCode_Screen.sql
/* Screen metadata procedures. ScreenID is INT IDENTITY; ProjectID via FK (Rule 10). */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_Screen_Listsp
    @ProjectID  INT           = NULL,   -- NULL = all projects
    @Search     NVARCHAR(100) = NULL,
    @Status     NVARCHAR(20)  = NULL,
    @PageNumber INT           = 1,
    @PageSize   INT           = 10,
    @UserID INT = NULL,
    @RoleName NVARCHAR(50) = N'Admin'
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 10;
    IF @PageSize > 200 SET @PageSize = 200;
    SET @Search = NULLIF(LTRIM(RTRIM(@Search)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');

    IF @ProjectID IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;

    SELECT  s.ScreenID, s.ProjectID, p.ProjectName, s.ScreenName, s.Description, s.ScreenType, s.Status, s.IsAppStartScreen, s.LandingConfigJson,
            s.CreatedBy, s.CreatedDate, s.UpdatedBy,
            COALESCE(s.UpdatedDate, s.CreatedDate) AS LastUpdated,
            s.RowVer,
            COUNT(1) OVER () AS TotalCount
    FROM MobileCode_Screen s
    INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID AND p.IsDeleted = 0
    WHERE s.IsDeleted = 0
      AND (@RoleName = N'Admin' OR (@RoleName = N'Project Manager' AND EXISTS (SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=s.ProjectID AND pm.UserID=@UserID)) OR (@RoleName = N'Developer' AND EXISTS (SELECT 1 FROM MobileCode_ScreenDeveloper sd JOIN MobileCode_ProjectDeveloper pd ON pd.ProjectID=s.ProjectID AND pd.UserID=sd.UserID WHERE sd.ScreenID=s.ScreenID AND sd.UserID=@UserID)))
      AND (@ProjectID IS NULL OR s.ProjectID = @ProjectID)
      AND (@Status IS NULL OR s.Status = @Status)
      AND (@Search IS NULL
           OR s.ScreenName  LIKE N'%' + @Search + N'%'
           OR s.Description LIKE N'%' + @Search + N'%'
           OR CAST(s.ScreenID AS NVARCHAR(20)) = @Search)
    ORDER BY s.ProjectID, s.ScreenID
    OFFSET (@PageNumber - 1) * @PageSize ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Screen_GetByIdsp
    @ScreenID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1
                   FROM MobileCode_Screen s
                   INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID AND p.IsDeleted = 0
                   WHERE s.ScreenID = @ScreenID AND s.IsDeleted = 0)
        THROW 50404, N'Screen not found.', 1;

    SELECT  s.ScreenID, s.ProjectID, p.ProjectName, s.ScreenName, s.Description, s.ScreenType, s.Status, s.IsAppStartScreen, s.LandingConfigJson,
            s.DesignJson, s.CreatedBy, s.CreatedDate, s.UpdatedBy,
            COALESCE(s.UpdatedDate, s.CreatedDate) AS LastUpdated,
            s.RowVer
    FROM MobileCode_Screen s
    INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID
    WHERE s.ScreenID = @ScreenID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Screen_Createsp
    @ProjectID     INT,
    @ScreenName    NVARCHAR(150),
    @Description   NVARCHAR(1000) = NULL,
    @ScreenType    NVARCHAR(30)   = N'Screen',
    @Status        NVARCHAR(20)   = N'Draft',
    @IsAppStartScreen BIT = 0,
    @LandingConfigJson NVARCHAR(MAX) = NULL,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64)   = NULL,
    @ClientIP      NVARCHAR(64)   = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @ScreenName  = LTRIM(RTRIM(@ScreenName));
    SET @Description = NULLIF(LTRIM(RTRIM(@Description)), N'');

    IF NOT EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;
    IF @ScreenName IS NULL OR @ScreenName = N''
        THROW 50400, N'Screen name is required.', 1;
    IF @ScreenType IS NULL OR @ScreenType NOT IN (N'Screen', N'AnimatedLanding')
        THROW 50400, N'Screen type is not supported.', 1;
    IF @Status IS NULL OR @Status NOT IN (N'Draft', N'Active', N'Inactive')
        THROW 50400, N'Status must be Draft, Active or Inactive.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_Screen
               WHERE ProjectID = @ProjectID AND ScreenName = @ScreenName AND IsDeleted = 0)
        THROW 50409, N'A screen with this name already exists in the project.', 1;

    DECLARE @ScreenID INT;
    DECLARE @Details NVARCHAR(4000) =
        (SELECT @ScreenName AS screenName, @ScreenType AS screenType, @Status AS status
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    IF @LandingConfigJson IS NOT NULL AND ISJSON(@LandingConfigJson) <> 1 THROW 50400, N'Invalid landing configuration JSON.', 1;
    BEGIN TRANSACTION;
        IF @IsAppStartScreen=1 UPDATE MobileCode_Screen SET IsAppStartScreen=0 WHERE ProjectID=@ProjectID AND IsAppStartScreen=1;
        INSERT INTO MobileCode_Screen (ProjectID, ScreenName, Description, ScreenType, Status, IsAppStartScreen, LandingConfigJson, CreatedBy)
        VALUES (@ProjectID, @ScreenName, @Description, @ScreenType, @Status, @IsAppStartScreen, @LandingConfigJson, @UserName);
        SET @ScreenID = CAST(SCOPE_IDENTITY() AS INT);

        UPDATE MobileCode_Project
        SET UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Screens', @ActionName = N'Create', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Screen',
             @EntityID = @ScreenID, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_Screen_GetByIdsp @ScreenID = @ScreenID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Screen_Updatesp
    @ScreenID      INT,
    @ScreenName    NVARCHAR(150),
    @Description   NVARCHAR(1000) = NULL,
    @ScreenType    NVARCHAR(30),
    @Status        NVARCHAR(20),
    @IsAppStartScreen BIT = 0,
    @LandingConfigJson NVARCHAR(MAX) = NULL,
    @RowVer        BINARY(8)      = NULL,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64)   = NULL,
    @ClientIP      NVARCHAR(64)   = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @ScreenName  = LTRIM(RTRIM(@ScreenName));
    SET @Description = NULLIF(LTRIM(RTRIM(@Description)), N'');

    DECLARE @ProjectID INT =
        (SELECT s.ProjectID
         FROM MobileCode_Screen s
         INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID AND p.IsDeleted = 0
         WHERE s.ScreenID = @ScreenID AND s.IsDeleted = 0);

    IF @ProjectID IS NULL
        THROW 50404, N'Screen not found.', 1;
    IF @ScreenName IS NULL OR @ScreenName = N''
        THROW 50400, N'Screen name is required.', 1;
    IF @ScreenType IS NULL OR @ScreenType NOT IN (N'Screen', N'AnimatedLanding')
        THROW 50400, N'Screen type is not supported.', 1;
    IF @Status IS NULL OR @Status NOT IN (N'Draft', N'Active', N'Inactive')
        THROW 50400, N'Status must be Draft, Active or Inactive.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_Screen
               WHERE ProjectID = @ProjectID AND ScreenName = @ScreenName
                 AND IsDeleted = 0 AND ScreenID <> @ScreenID)
        THROW 50409, N'A screen with this name already exists in the project.', 1;

    DECLARE @Details NVARCHAR(4000) =
        (SELECT @ScreenName AS screenName, @ScreenType AS screenType, @Status AS status
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    IF @LandingConfigJson IS NOT NULL AND ISJSON(@LandingConfigJson) <> 1 THROW 50400, N'Invalid landing configuration JSON.', 1;
    BEGIN TRANSACTION;
        IF @IsAppStartScreen=1 UPDATE MobileCode_Screen SET IsAppStartScreen=0 WHERE ProjectID=@ProjectID AND ScreenID<>@ScreenID AND IsAppStartScreen=1;
        UPDATE MobileCode_Screen
        SET IsAppStartScreen = @IsAppStartScreen,
            LandingConfigJson = @LandingConfigJson,
            ScreenName  = @ScreenName,
            Description = @Description,
            ScreenType  = @ScreenType,
            Status      = @Status,
            UpdatedBy   = @UserName,
            UpdatedDate = SYSUTCDATETIME()
        WHERE ScreenID = @ScreenID
          AND IsDeleted = 0
          AND (@RowVer IS NULL OR RowVer = @RowVer);

        IF @@ROWCOUNT = 0
            THROW 50409, N'This screen was changed by another user. Reload it and try again.', 1;

        UPDATE MobileCode_Project
        SET UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Screens', @ActionName = N'Update', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Screen',
             @EntityID = @ScreenID, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_Screen_GetByIdsp @ScreenID = @ScreenID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_Screen_Deletesp
    @ScreenID      INT,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64) = NULL,
    @ClientIP      NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @ProjectID INT =
        (SELECT ProjectID FROM MobileCode_Screen WHERE ScreenID = @ScreenID AND IsDeleted = 0);

    IF @ProjectID IS NULL
        THROW 50404, N'Screen not found.', 1;

    IF EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ScreenID=@ScreenID AND IsAppStartScreen=1) THROW 50409, N'Choose a replacement App Start Screen before deleting.', 1;
    BEGIN TRANSACTION;
        UPDATE MobileCode_Screen
        SET IsDeleted = 1, UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ScreenID = @ScreenID;

        UPDATE MobileCode_Project
        SET UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Screens', @ActionName = N'Delete', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Screen',
             @EntityID = @ScreenID, @ProjectID = @ProjectID, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    SELECT @ScreenID AS ScreenID, @ProjectID AS ProjectID, CAST(1 AS BIT) AS IsDeleted;
END
GO

GO


-- SOURCE: database/sps/060_MobileCode_Dashboard.sql
/* Dashboard summary: result set 1 = counts (DataSourceCount = registered gateway operations, Phase 3),
   result set 2 = five most recently updated projects. */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_Dashboard_GetSummarysp
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        (SELECT COUNT(1) FROM MobileCode_vw_ProjectSummary)                         AS ProjectCount,
        (SELECT COUNT(1) FROM MobileCode_vw_ProjectSummary WHERE Status = N'Active') AS ActiveProjectCount,
        (SELECT COUNT(1)
           FROM MobileCode_Screen s
           INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID AND p.IsDeleted = 0
          WHERE s.IsDeleted = 0)                                                         AS ScreenCount,
        (SELECT COUNT(1) FROM MobileCode_GatewayOperation WHERE IsDeleted = 0)       AS DataSourceCount;

    SELECT TOP (5) ProjectID, ProjectName, CurrentVersion, Status, LastUpdated, ScreenCount
    FROM MobileCode_vw_ProjectSummary
    ORDER BY LastUpdated DESC, ProjectID DESC;
END
GO

GO


-- SOURCE: database/sps/070_MobileCode_ScreenDesign.sql
/* Screen design JSON and immutable design version history (FR-SCR-003, FR-DJ-001). */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_ScreenDesign_GetCurrentsp
    @ScreenID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1
                   FROM MobileCode_Screen s
                   INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID AND p.IsDeleted = 0
                   WHERE s.ScreenID = @ScreenID AND s.IsDeleted = 0)
        THROW 50404, N'Screen not found.', 1;

    SELECT  s.ScreenID, s.ProjectID, p.ProjectName, s.ScreenName, s.DesignJson, s.CurrentDesignVersionNo,
            v.CreatedBy AS DesignSavedBy, v.CreatedDate AS DesignSavedDate
    FROM MobileCode_Screen s
    INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID
    LEFT JOIN MobileCode_ScreenDesignVersion v
           ON v.ScreenID = s.ScreenID AND v.VersionNo = s.CurrentDesignVersionNo
    WHERE s.ScreenID = @ScreenID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ScreenDesign_Savesp
    @ScreenID          INT,
    @DesignJson        NVARCHAR(MAX),
    @SchemaVersion     NVARCHAR(10),
    @Comment           NVARCHAR(500) = NULL,
    @ExpectedVersionNo INT           = NULL,   -- optimistic concurrency: current version the editor loaded (0 = none yet)
    @UserName          NVARCHAR(100),
    @CorrelationID     NVARCHAR(64)  = NULL,
    @ClientIP          NVARCHAR(64)  = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @DesignJson IS NULL OR ISJSON(@DesignJson) = 0
        THROW 50400, N'Design must be a valid JSON document.', 1;
    IF @SchemaVersion IS NULL OR LTRIM(RTRIM(@SchemaVersion)) = N''
        THROW 50400, N'Schema version is required.', 1;

    DECLARE @ProjectID INT, @CurrentVersionNo INT, @NewVersionNo INT;

    BEGIN TRANSACTION;
        SELECT @ProjectID = s.ProjectID, @CurrentVersionNo = ISNULL(s.CurrentDesignVersionNo, 0)
        FROM MobileCode_Screen s WITH (UPDLOCK, HOLDLOCK)
        INNER JOIN MobileCode_Project p ON p.ProjectID = s.ProjectID AND p.IsDeleted = 0
        WHERE s.ScreenID = @ScreenID AND s.IsDeleted = 0;

        IF @ProjectID IS NULL
            THROW 50404, N'Screen not found.', 1;
        IF @ExpectedVersionNo IS NOT NULL AND @ExpectedVersionNo <> @CurrentVersionNo
            THROW 50409, N'This design was saved by another user. Reload it and try again.', 1;

        SET @NewVersionNo = @CurrentVersionNo + 1;

        INSERT INTO MobileCode_ScreenDesignVersion (ScreenID, VersionNo, SchemaVersion, DesignJson, Comment, CreatedBy)
        VALUES (@ScreenID, @NewVersionNo, @SchemaVersion, @DesignJson, NULLIF(LTRIM(RTRIM(@Comment)), N''), @UserName);

        UPDATE MobileCode_Screen
        SET DesignJson = @DesignJson,
            CurrentDesignVersionNo = @NewVersionNo,
            UpdatedBy = @UserName,
            UpdatedDate = SYSUTCDATETIME()
        WHERE ScreenID = @ScreenID;

        UPDATE MobileCode_Project
        SET UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        DECLARE @Details NVARCHAR(4000) =
            (SELECT @NewVersionNo AS versionNo, @SchemaVersion AS schemaVersion, LEN(@DesignJson) AS length
             FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Designs', @ActionName = N'Save', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Screen',
             @EntityID = @ScreenID, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    SELECT ScreenDesignVersionID, ScreenID, VersionNo, SchemaVersion, Comment, CreatedBy, CreatedDate,
           CAST(1 AS BIT) AS IsCurrent
    FROM MobileCode_ScreenDesignVersion
    WHERE ScreenID = @ScreenID AND VersionNo = @NewVersionNo;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ScreenDesignVersion_Listsp
    @ScreenID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_Screen WHERE ScreenID = @ScreenID AND IsDeleted = 0)
        THROW 50404, N'Screen not found.', 1;

    SELECT  v.ScreenDesignVersionID, v.ScreenID, v.VersionNo, v.SchemaVersion, v.Comment, v.CreatedBy, v.CreatedDate,
            LEN(v.DesignJson) AS DesignLength,
            CAST(CASE WHEN v.VersionNo = s.CurrentDesignVersionNo THEN 1 ELSE 0 END AS BIT) AS IsCurrent
    FROM MobileCode_ScreenDesignVersion v
    INNER JOIN MobileCode_Screen s ON s.ScreenID = v.ScreenID
    WHERE v.ScreenID = @ScreenID
    ORDER BY v.VersionNo DESC;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ScreenDesignVersion_GetByNumbersp
    @ScreenID  INT,
    @VersionNo INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1
                   FROM MobileCode_ScreenDesignVersion v
                   INNER JOIN MobileCode_Screen s ON s.ScreenID = v.ScreenID AND s.IsDeleted = 0
                   WHERE v.ScreenID = @ScreenID AND v.VersionNo = @VersionNo)
        THROW 50404, N'Design version not found.', 1;

    SELECT  v.ScreenDesignVersionID, v.ScreenID, v.VersionNo, v.SchemaVersion, v.DesignJson, v.Comment,
            v.CreatedBy, v.CreatedDate,
            CAST(CASE WHEN v.VersionNo = s.CurrentDesignVersionNo THEN 1 ELSE 0 END AS BIT) AS IsCurrent
    FROM MobileCode_ScreenDesignVersion v
    INNER JOIN MobileCode_Screen s ON s.ScreenID = v.ScreenID
    WHERE v.ScreenID = @ScreenID AND v.VersionNo = @VersionNo;
END
GO

GO


-- SOURCE: database/sps/080_MobileCode_ProjectSetting_Export.sql
/* Project app settings (FR-SET-003) and generation input (FR-GEN). */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE MobileCode_ProjectSetting_Updatesp
    @ProjectID         INT,
    @AppDisplayName    NVARCHAR(100) = NULL,
    @ExpoSlug          NVARCHAR(100) = NULL,
    @AndroidPackage    NVARCHAR(150) = NULL,
    @ApiBaseUrlDev     NVARCHAR(400) = NULL,
    @ApiBaseUrlTest    NVARCHAR(400) = NULL,
    @ApiBaseUrlProd    NVARCHAR(400) = NULL,
    @ThemePrimaryColor NVARCHAR(7)   = NULL,
    @UserName          NVARCHAR(100),
    @CorrelationID     NVARCHAR(64)  = NULL,
    @ClientIP          NVARCHAR(64)  = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;

    DECLARE @Details NVARCHAR(4000) =
        (SELECT @AppDisplayName AS appDisplayName, @ExpoSlug AS expoSlug, @AndroidPackage AS androidPackage,
                @ApiBaseUrlDev AS apiBaseUrlDev, @ApiBaseUrlTest AS apiBaseUrlTest, @ApiBaseUrlProd AS apiBaseUrlProd, @ThemePrimaryColor AS themePrimaryColor
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES);

    BEGIN TRANSACTION;
        UPDATE MobileCode_Project
        SET AppDisplayName    = NULLIF(LTRIM(RTRIM(@AppDisplayName)), N''),
            ExpoSlug          = NULLIF(LTRIM(RTRIM(@ExpoSlug)), N''),
            AndroidPackage    = NULLIF(LTRIM(RTRIM(@AndroidPackage)), N''),
            ApiBaseUrlDev     = NULLIF(LTRIM(RTRIM(@ApiBaseUrlDev)), N''),
            ApiBaseUrlTest    = NULLIF(LTRIM(RTRIM(@ApiBaseUrlTest)), N''),
            ApiBaseUrlProd    = NULLIF(LTRIM(RTRIM(@ApiBaseUrlProd)), N''),
            ThemePrimaryColor = NULLIF(LTRIM(RTRIM(@ThemePrimaryColor)), N''),
            UpdatedBy         = @UserName,
            UpdatedDate       = SYSUTCDATETIME()
        WHERE ProjectID = @ProjectID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Settings', @ActionName = N'Update', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'Project',
             @EntityID = @ProjectID, @ProjectID = @ProjectID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_Project_GetByIdsp @ProjectID = @ProjectID;
END
GO

/* Generation input.
   @ProjectVersionID NULL : current settings and current screen designs.
   @ProjectVersionID set  : the version snapshot (FR-SCR-004) - settings and design versions as recorded.
   Result set 1: project (+ SettingsJson and VersionNumber for a snapshot). Result set 2: screens with design JSON. */
CREATE OR ALTER PROCEDURE MobileCode_Project_GetExportDatasp
    @ProjectID        INT,
    @ProjectVersionID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_vw_ProjectSummary WHERE ProjectID = @ProjectID)
        THROW 50404, N'Project not found.', 1;
    IF @ProjectVersionID IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM MobileCode_ProjectVersion WHERE ProjectVersionID = @ProjectVersionID AND ProjectID = @ProjectID)
        THROW 50404, N'Project version not found.', 1;

    IF @ProjectVersionID IS NULL
    BEGIN
        SELECT  ProjectID, ProjectName, Description, CurrentVersion, Status,
                AppDisplayName, ExpoSlug, AndroidPackage, ApiBaseUrlDev, ApiBaseUrlTest, ApiBaseUrlProd, ThemePrimaryColor,
                CAST(NULL AS NVARCHAR(MAX)) AS SettingsJson, CAST(NULL AS INT) AS ProjectVersionID
        FROM MobileCode_vw_ProjectSummary
        WHERE ProjectID = @ProjectID;

        SELECT  s.ScreenID, s.ScreenName, s.Status, s.DesignJson, s.CurrentDesignVersionNo, s.ScreenType, s.IsAppStartScreen, s.LandingConfigJson
        FROM MobileCode_Screen s
        WHERE s.ProjectID = @ProjectID AND s.IsDeleted = 0
        ORDER BY s.ScreenID;
        RETURN;
    END

    SELECT  p.ProjectID, p.ProjectName, p.Description, v.VersionNumber AS CurrentVersion, p.Status,
            p.AppDisplayName, p.ExpoSlug, p.AndroidPackage, p.ApiBaseUrlDev, p.ApiBaseUrlTest, p.ApiBaseUrlProd, p.ThemePrimaryColor,
            v.SettingsJson, v.ProjectVersionID
    FROM MobileCode_vw_ProjectSummary p
    INNER JOIN MobileCode_ProjectVersion v ON v.ProjectID = p.ProjectID
    WHERE p.ProjectID = @ProjectID AND v.ProjectVersionID = @ProjectVersionID;

    SELECT  vs.ScreenID, vs.ScreenName, vs.ScreenStatus AS Status, dv.DesignJson, vs.DesignVersionNo AS CurrentDesignVersionNo, s.ScreenType, s.IsAppStartScreen, s.LandingConfigJson
    FROM MobileCode_ProjectVersionScreen vs
    INNER JOIN MobileCode_Screen s ON s.ScreenID = vs.ScreenID AND s.ProjectID = @ProjectID
    LEFT JOIN MobileCode_ScreenDesignVersion dv
           ON dv.ScreenID = vs.ScreenID AND dv.VersionNo = vs.DesignVersionNo
    WHERE vs.ProjectVersionID = @ProjectVersionID
    ORDER BY vs.ScreenID;
END
GO

GO


-- SOURCE: database/sps/090_MobileCode_GatewayOperation.sql
/* Gateway operation registry (FR-BND-006, OD-01).
   Registering or changing an operation is the Administrator's approval; every change is audited
   in the same transaction (Rule 07). Executions are audited by the gateway via AuditLog_Insertsp. */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/* Shared validation of the FR-BND-006 fields. THROW 50400 on the first problem. */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_Validatesp
    @OperationKey   NVARCHAR(100),
    @ProcedureName  NVARCHAR(261),
    @Environment    NVARCHAR(20),
    @AccessType     NVARCHAR(10),
    @RiskLevel      NVARCHAR(20),
    @AllowedRoles   NVARCHAR(200),
    @TimeoutSeconds INT
AS
BEGIN
    SET NOCOUNT ON;

    IF @OperationKey IS NULL OR @OperationKey NOT LIKE N'[a-z]%' OR @OperationKey LIKE N'%[^a-z0-9._-]%' OR LEN(@OperationKey) < 3
        THROW 50400, N'Operation identifier must start with a letter and use lowercase letters, digits, dots, hyphens or underscores (e.g. workorders.list).', 1;
    IF @ProcedureName IS NULL OR LEN(@ProcedureName) < 3 OR @ProcedureName LIKE N'%[^A-Za-z0-9_.]%'
       OR @ProcedureName NOT LIKE N'%_.%_' OR @ProcedureName LIKE N'%.%.%'
        THROW 50400, N'Procedure name must be schema.procedure (letters, digits, underscores).', 1;
    IF @Environment IS NULL OR @Environment NOT IN (N'Development', N'Testing')
        THROW 50400, N'Environment must be Development or Testing in the POC.', 1;
    IF @AccessType IS NULL OR @AccessType NOT IN (N'Read', N'Write')
        THROW 50400, N'Classification must be Read or Write.', 1;
    IF @RiskLevel IS NULL OR @RiskLevel NOT IN (N'Low', N'Medium', N'High', N'Unclassified')
        THROW 50400, N'Risk level must be Low, Medium, High or Unclassified.', 1;
    IF @TimeoutSeconds IS NULL OR @TimeoutSeconds NOT BETWEEN 1 AND 30
        THROW 50400, N'Timeout must be between 1 and 30 seconds.', 1;
    IF @AllowedRoles IS NULL OR LTRIM(RTRIM(@AllowedRoles)) = N''
        THROW 50400, N'Choose at least one allowed role.', 1;
    IF EXISTS (SELECT 1 FROM STRING_SPLIT(@AllowedRoles, N',')
               WHERE LTRIM(RTRIM(value)) NOT IN (N'Developer', N'Administrator', N'Anonymous'))
        THROW 50400, N'Allowed roles can only be Developer, Administrator and Anonymous.', 1;
END
GO

/* List (Developers read the registry to bind data sources; Administrators manage it). */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_Listsp
    @Environment NVARCHAR(20)  = NULL,
    @AccessType  NVARCHAR(10)  = NULL,
    @Search      NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Search = NULLIF(LTRIM(RTRIM(@Search)), N'');

    SELECT  o.OperationID, o.OperationKey, o.ProcedureName, o.Environment, o.AccessType, o.RiskLevel,
            o.AllowedRoles, o.TimeoutSeconds, o.CreatedBy, o.CreatedDate, o.UpdatedBy, o.UpdatedDate,
            CAST(CASE WHEN s.ResultSetsJson IS NULL THEN 0 ELSE 1 END AS BIT) AS HasResultSchema,
            s.SchemaSource
    FROM MobileCode_GatewayOperation o
    LEFT JOIN MobileCode_GatewayOperationSchema s ON s.OperationID = o.OperationID
    WHERE o.IsDeleted = 0
      AND (@Environment IS NULL OR o.Environment = @Environment)
      AND (@AccessType IS NULL OR o.AccessType = @AccessType)
      AND (@Search IS NULL OR o.OperationKey LIKE N'%' + @Search + N'%' OR o.ProcedureName LIKE N'%' + @Search + N'%')
    ORDER BY o.OperationKey, o.Environment;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_GetByIdsp
    @OperationID INT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_GatewayOperation WHERE OperationID = @OperationID AND IsDeleted = 0)
        THROW 50404, N'Gateway operation not found.', 1;

    SELECT  o.OperationID, o.OperationKey, o.ProcedureName, o.Environment, o.AccessType, o.RiskLevel,
            o.AllowedRoles, o.TimeoutSeconds, o.CreatedBy, o.CreatedDate, o.UpdatedBy, o.UpdatedDate, o.RowVer,
            s.ParametersJson, s.ResultSetsJson, s.SchemaSource, s.UpdatedBy AS SchemaUpdatedBy, s.UpdatedDate AS SchemaUpdatedDate
    FROM MobileCode_GatewayOperation o
    LEFT JOIN MobileCode_GatewayOperationSchema s ON s.OperationID = o.OperationID
    WHERE o.OperationID = @OperationID;
END
GO

/* Gateway execution lookup: only registered, non-deleted operations resolve (AC-BND-002). */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_GetByKeysp
    @OperationKey NVARCHAR(100),
    @Environment  NVARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    SELECT  o.OperationID, o.OperationKey, o.ProcedureName, o.Environment, o.AccessType, o.RiskLevel,
            o.AllowedRoles, o.TimeoutSeconds, s.ParametersJson, s.ResultSetsJson
    FROM MobileCode_GatewayOperation o
    LEFT JOIN MobileCode_GatewayOperationSchema s ON s.OperationID = o.OperationID
    WHERE o.OperationKey = @OperationKey AND o.Environment = @Environment AND o.IsDeleted = 0;
END
GO

/* Register (Administrator). @ParametersJson comes from discovery of the procedure (sp_sproc_columns). */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_Createsp
    @OperationKey   NVARCHAR(100),
    @ProcedureName  NVARCHAR(261),
    @Environment    NVARCHAR(20),
    @AccessType     NVARCHAR(10),
    @RiskLevel      NVARCHAR(20),
    @AllowedRoles   NVARCHAR(200),
    @TimeoutSeconds INT,
    @ParametersJson NVARCHAR(MAX),
    @UserName       NVARCHAR(100),
    @CorrelationID  NVARCHAR(64) = NULL,
    @ClientIP       NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @OperationKey = LTRIM(RTRIM(@OperationKey));
    SET @ProcedureName = LTRIM(RTRIM(@ProcedureName));
    EXEC MobileCode_GatewayOperation_Validatesp
         @OperationKey = @OperationKey, @ProcedureName = @ProcedureName, @Environment = @Environment,
         @AccessType = @AccessType, @RiskLevel = @RiskLevel, @AllowedRoles = @AllowedRoles, @TimeoutSeconds = @TimeoutSeconds;
    IF @ParametersJson IS NULL OR ISJSON(@ParametersJson) = 0
        THROW 50400, N'Procedure parameters could not be read. Discover the procedure again.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_GatewayOperation
               WHERE OperationKey = @OperationKey AND Environment = @Environment AND IsDeleted = 0)
        THROW 50409, N'This operation identifier is already registered for this environment.', 1;

    DECLARE @NewID INT;
    DECLARE @Details NVARCHAR(4000) =
        (SELECT @OperationKey AS operationKey, @ProcedureName AS procedureName, @Environment AS environment,
                @AccessType AS accessType, @RiskLevel AS riskLevel, @AllowedRoles AS allowedRoles, @TimeoutSeconds AS timeoutSeconds
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    BEGIN TRANSACTION;
        INSERT INTO MobileCode_GatewayOperation
            (OperationKey, ProcedureName, Environment, AccessType, RiskLevel, AllowedRoles, TimeoutSeconds, CreatedBy)
        VALUES
            (@OperationKey, @ProcedureName, @Environment, @AccessType, @RiskLevel, @AllowedRoles, @TimeoutSeconds, @UserName);
        SET @NewID = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO MobileCode_GatewayOperationSchema (OperationID, ParametersJson, UpdatedBy)
        VALUES (@NewID, @ParametersJson, @UserName);

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Gateway', @ActionName = N'Register', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'GatewayOperation',
             @EntityID = @NewID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_GatewayOperation_GetByIdsp @OperationID = @NewID;
END
GO

/* Change classification (Administrator). Changing the procedure clears the stored result-set fields. */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_Updatesp
    @OperationID    INT,
    @OperationKey   NVARCHAR(100),
    @ProcedureName  NVARCHAR(261),
    @Environment    NVARCHAR(20),
    @AccessType     NVARCHAR(10),
    @RiskLevel      NVARCHAR(20),
    @AllowedRoles   NVARCHAR(200),
    @TimeoutSeconds INT,
    @ParametersJson NVARCHAR(MAX),
    @RowVer         BINARY(8)    = NULL,
    @UserName       NVARCHAR(100),
    @CorrelationID  NVARCHAR(64) = NULL,
    @ClientIP       NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SET @OperationKey = LTRIM(RTRIM(@OperationKey));
    SET @ProcedureName = LTRIM(RTRIM(@ProcedureName));
    IF NOT EXISTS (SELECT 1 FROM MobileCode_GatewayOperation WHERE OperationID = @OperationID AND IsDeleted = 0)
        THROW 50404, N'Gateway operation not found.', 1;
    EXEC MobileCode_GatewayOperation_Validatesp
         @OperationKey = @OperationKey, @ProcedureName = @ProcedureName, @Environment = @Environment,
         @AccessType = @AccessType, @RiskLevel = @RiskLevel, @AllowedRoles = @AllowedRoles, @TimeoutSeconds = @TimeoutSeconds;
    IF @ParametersJson IS NULL OR ISJSON(@ParametersJson) = 0
        THROW 50400, N'Procedure parameters could not be read. Discover the procedure again.', 1;
    IF EXISTS (SELECT 1 FROM MobileCode_GatewayOperation
               WHERE OperationKey = @OperationKey AND Environment = @Environment AND IsDeleted = 0 AND OperationID <> @OperationID)
        THROW 50409, N'This operation identifier is already registered for this environment.', 1;

    DECLARE @OldProcedure NVARCHAR(261) = (SELECT ProcedureName FROM MobileCode_GatewayOperation WHERE OperationID = @OperationID);
    DECLARE @Details NVARCHAR(4000) =
        (SELECT o.AccessType AS fromAccessType, @AccessType AS accessType, o.RiskLevel AS fromRiskLevel, @RiskLevel AS riskLevel,
                o.AllowedRoles AS fromAllowedRoles, @AllowedRoles AS allowedRoles, o.ProcedureName AS fromProcedureName,
                @ProcedureName AS procedureName, @OperationKey AS operationKey, @Environment AS environment, @TimeoutSeconds AS timeoutSeconds
         FROM MobileCode_GatewayOperation o WHERE o.OperationID = @OperationID
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    BEGIN TRANSACTION;
        UPDATE MobileCode_GatewayOperation
        SET OperationKey   = @OperationKey,
            ProcedureName  = @ProcedureName,
            Environment    = @Environment,
            AccessType     = @AccessType,
            RiskLevel      = @RiskLevel,
            AllowedRoles   = @AllowedRoles,
            TimeoutSeconds = @TimeoutSeconds,
            UpdatedBy      = @UserName,
            UpdatedDate    = SYSUTCDATETIME()
        WHERE OperationID = @OperationID
          AND IsDeleted = 0
          AND (@RowVer IS NULL OR RowVer = @RowVer);

        IF @@ROWCOUNT = 0
            THROW 50409, N'This operation was changed by another user. Reload it and try again.', 1;

        UPDATE MobileCode_GatewayOperationSchema
        SET ParametersJson = @ParametersJson,
            ResultSetsJson = CASE WHEN @OldProcedure = @ProcedureName THEN ResultSetsJson ELSE NULL END,
            SchemaSource   = CASE WHEN @OldProcedure = @ProcedureName THEN SchemaSource ELSE NULL END,
            UpdatedBy      = @UserName,
            UpdatedDate    = SYSUTCDATETIME()
        WHERE OperationID = @OperationID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Gateway', @ActionName = N'Update', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'GatewayOperation',
             @EntityID = @OperationID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_GatewayOperation_GetByIdsp @OperationID = @OperationID;
END
GO

/* Unregister (soft delete). The identifier can be registered again later; executions stop immediately. */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperation_Deletesp
    @OperationID   INT,
    @UserName      NVARCHAR(100),
    @CorrelationID NVARCHAR(64) = NULL,
    @ClientIP      NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_GatewayOperation WHERE OperationID = @OperationID AND IsDeleted = 0)
        THROW 50404, N'Gateway operation not found.', 1;

    DECLARE @Details NVARCHAR(4000) =
        (SELECT OperationKey AS operationKey, Environment AS environment, ProcedureName AS procedureName
         FROM MobileCode_GatewayOperation WHERE OperationID = @OperationID
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    BEGIN TRANSACTION;
        UPDATE MobileCode_GatewayOperation
        SET IsDeleted = 1, UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE OperationID = @OperationID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Gateway', @ActionName = N'Unregister', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'GatewayOperation',
             @EntityID = @OperationID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;
END
GO

/* Store the result-set field list (FR-BND-004): discovered by a sample run or entered manually. */
CREATE OR ALTER PROCEDURE MobileCode_GatewayOperationSchema_Savesp
    @OperationID    INT,
    @ResultSetsJson NVARCHAR(MAX),
    @SchemaSource   NVARCHAR(20),
    @UserName       NVARCHAR(100),
    @CorrelationID  NVARCHAR(64) = NULL,
    @ClientIP       NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM MobileCode_GatewayOperation WHERE OperationID = @OperationID AND IsDeleted = 0)
        THROW 50404, N'Gateway operation not found.', 1;
    IF @ResultSetsJson IS NULL OR ISJSON(@ResultSetsJson) = 0
        THROW 50400, N'Result-set fields must be valid JSON.', 1;
    IF @SchemaSource IS NULL OR @SchemaSource NOT IN (N'Discovered', N'Manual')
        THROW 50400, N'Schema source must be Discovered or Manual.', 1;

    DECLARE @Details NVARCHAR(4000) =
        (SELECT @SchemaSource AS schemaSource, (SELECT COUNT(*) FROM OPENJSON(@ResultSetsJson)) AS resultSets
         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER);

    BEGIN TRANSACTION;
        UPDATE MobileCode_GatewayOperationSchema
        SET ResultSetsJson = @ResultSetsJson, SchemaSource = @SchemaSource,
            UpdatedBy = @UserName, UpdatedDate = SYSUTCDATETIME()
        WHERE OperationID = @OperationID;

        EXEC MobileCode_AuditLog_Insertsp
             @ModuleName = N'Gateway', @ActionName = N'SchemaSave', @UserName = @UserName,
             @CorrelationID = @CorrelationID, @EntityType = N'GatewayOperation',
             @EntityID = @OperationID, @Details = @Details, @ClientIP = @ClientIP;
    COMMIT TRANSACTION;

    EXEC MobileCode_GatewayOperation_GetByIdsp @OperationID = @OperationID;
END
GO

GO


-- SOURCE: database/sps/100_MobileCode_Roles.sql
CREATE OR ALTER PROCEDURE MobileCode_Access_Project_sp @UserID INT,@ProjectID INT AS
BEGIN SET NOCOUNT ON;
 SELECT CAST(CASE WHEN EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE UserID=@UserID AND ProjectID=@ProjectID) OR EXISTS(SELECT 1 FROM MobileCode_ProjectDeveloper WHERE UserID=@UserID AND ProjectID=@ProjectID) THEN 1 ELSE 0 END AS BIT) Allowed;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_Access_Screen_sp @UserID INT,@ScreenID INT AS
BEGIN SET NOCOUNT ON;
 SELECT CAST(CASE WHEN EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm JOIN MobileCode_Screen s ON s.ProjectID=pm.ProjectID WHERE s.ScreenID=@ScreenID AND pm.UserID=@UserID AND s.IsDeleted=0) OR EXISTS(SELECT 1 FROM MobileCode_ScreenDeveloper sd JOIN MobileCode_Screen s ON s.ScreenID=sd.ScreenID JOIN MobileCode_ProjectDeveloper pd ON pd.ProjectID=s.ProjectID AND pd.UserID=sd.UserID WHERE sd.ScreenID=@ScreenID AND sd.UserID=@UserID AND s.IsDeleted=0) THEN 1 ELSE 0 END AS BIT) Allowed;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_User_List_sp AS
BEGIN SET NOCOUNT ON; SELECT UserID,UserName,DisplayName,RoleName,IsActive FROM MobileCode_User ORDER BY UserName; END
GO
CREATE OR ALTER PROCEDURE MobileCode_Role_ProjectManagers_sp @ProjectID INT AS
BEGIN SET NOCOUNT ON; SELECT UserID FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID; END
GO
CREATE OR ALTER PROCEDURE MobileCode_Role_ProjectDevelopers_sp @ProjectID INT AS
BEGIN SET NOCOUNT ON; SELECT UserID FROM MobileCode_ProjectDeveloper WHERE ProjectID=@ProjectID; END
GO
CREATE OR ALTER PROCEDURE MobileCode_Role_ScreenDevelopers_sp @ScreenID INT AS
BEGIN SET NOCOUNT ON; SELECT UserID FROM MobileCode_ScreenDeveloper WHERE ScreenID=@ScreenID; END
GO
CREATE OR ALTER PROCEDURE MobileCode_Role_AssignProjectManager_sp @ProjectID INT,@UserID INT AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_User WHERE UserID=@UserID AND RoleName=N'Project Manager' AND IsActive=1) THROW 50400,N'Active Project Manager required.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID AND IsDeleted=0) THROW 50404,N'Project not found.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID) INSERT INTO MobileCode_ProjectManager(ProjectID,UserID) VALUES(@ProjectID,@UserID);
END
GO
CREATE OR ALTER PROCEDURE MobileCode_Role_AssignProjectDeveloper_sp @ProjectID INT,@UserID INT AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_User WHERE UserID=@UserID AND RoleName=N'Developer' AND IsActive=1) THROW 50400,N'Active Developer required.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID AND IsDeleted=0) THROW 50404,N'Project not found.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID) THROW 50400,N'Assign a Project Manager first.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDeveloper WHERE ProjectID=@ProjectID AND UserID=@UserID) INSERT INTO MobileCode_ProjectDeveloper(ProjectID,UserID) VALUES(@ProjectID,@UserID);
END
GO
CREATE OR ALTER PROCEDURE MobileCode_Role_AssignScreenDeveloper_sp @ScreenID INT,@UserID INT AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Screen s JOIN MobileCode_ProjectDeveloper pd ON pd.ProjectID=s.ProjectID WHERE s.ScreenID=@ScreenID AND s.IsDeleted=0 AND pd.UserID=@UserID) THROW 50403,N'Developer must be assigned to this project.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ScreenDeveloper WHERE ScreenID=@ScreenID AND UserID=@UserID) INSERT INTO MobileCode_ScreenDeveloper(ScreenID,UserID) VALUES(@ScreenID,@UserID);
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Create_sp @ProjectID INT=NULL,@UserID INT,@Remarks NVARCHAR(1000)=NULL,
 @ExternalAppVersionID INT=NULL,@EasProfile NVARCHAR(60)=NULL AS
BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 IF (@ProjectID IS NULL AND @ExternalAppVersionID IS NULL) OR (@ProjectID IS NOT NULL AND @ExternalAppVersionID IS NOT NULL)
  THROW 50400,N'Choose a Studio project or an external app version.',1;
 BEGIN TRAN;
 IF @ExternalAppVersionID IS NOT NULL
 BEGIN
  -- External app (Increment 95): the version must have passed the upload check and been tested locally.
  DECLARE @AppID INT,@VStatus NVARCHAR(20),@Tested BIT;
  SELECT @AppID=v.ExternalAppID,@VStatus=v.Status,@Tested=v.TestedLocally FROM MobileCode_ExternalAppVersion v
   JOIN MobileCode_ExternalApp a ON a.ExternalAppID=v.ExternalAppID AND a.IsActive=1 WHERE v.ExternalAppVersionID=@ExternalAppVersionID;
  IF @AppID IS NULL THROW 50404,N'App version not found.',1;
  IF NOT EXISTS(SELECT 1 FROM MobileCode_ExternalAppManager WHERE ExternalAppID=@AppID AND UserID=@UserID)
   THROW 50403,N'You are not a Project Manager of this app.',1;
  IF @VStatus<>N'Ready' THROW 50410,N'This version did not pass the upload check. Upload a corrected ZIP.',1;
  IF @Tested<>1 THROW 50411,N'Confirm the version was tested locally with Expo before requesting a build.',1;
  IF NULLIF(LTRIM(RTRIM(@EasProfile)),N'') IS NULL THROW 50412,N'Choose the eas.json build profile.',1;
  IF EXISTS(SELECT 1 FROM MobileCode_BuildRequest b JOIN MobileCode_ExternalAppVersion v ON v.ExternalAppVersionID=b.ExternalAppVersionID
            WHERE v.ExternalAppID=@AppID AND (b.ApprovalStatus=N'Pending' OR (b.ApprovalStatus=N'Approved' AND b.BuildStatus IN (N'NotStarted',N'Building'))))
   THROW 50414,N'This app already has a build request waiting or building. A finished (completed or failed) one does not block a new version.',1;
  INSERT INTO MobileCode_BuildRequest(ProjectID,ExternalAppVersionID,EasProfile,RequestedBy,Remarks) VALUES(NULL,@ExternalAppVersionID,@EasProfile,@UserID,@Remarks);
  SELECT CAST(SCOPE_IDENTITY() AS INT) BuildRequestID;
  COMMIT;
  RETURN;
 END;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID)
  THROW 50403,N'Project Manager assignment required.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID AND StatusCode=N'APPLICATION_COMPLETED')
  THROW 50410,N'Application must be completed before requesting a build.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0)
  THROW 50411,N'Application must contain at least one screen.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus d ON d.ScreenID=s.ScreenID
   WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (d.StatusCode IS NULL OR d.StatusCode<>N'SCREEN_COMPLETED'))
  THROW 50412,N'All application screens must be completed.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_Screen s WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0
   AND NOT EXISTS(SELECT 1 FROM MobileCode_FunctionalTestResult t WHERE t.ScreenID=s.ScreenID AND t.Result=N'PASS'
     AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=s.ScreenID)))
  THROW 50413,N'All screens must have a latest PASS functional test.',1;
 -- Only a request still waiting for approval, or approved and not yet built / building, blocks a new one.
 -- A finished request (build completed or failed, or rejected) does not: changes after a build get a new request.
 IF EXISTS(SELECT 1 FROM MobileCode_BuildRequest WHERE ProjectID=@ProjectID
           AND (ApprovalStatus=N'Pending' OR (ApprovalStatus=N'Approved' AND BuildStatus IN (N'NotStarted',N'Building'))))
  THROW 50414,N'This application already has a build request waiting for approval or building. A finished (completed or failed) one does not block a new request.',1;
 -- The request keeps the project's current code changes (if any): the Admin approves exactly what is built.
 INSERT INTO MobileCode_BuildRequest(ProjectID,RequestedBy,Remarks,CodeChangeSetID)
 SELECT @ProjectID,@UserID,@Remarks,(SELECT CodeChangeSetID FROM dbo.MobileCode_ProjectCodeChangeSet WHERE ProjectID=@ProjectID AND IsCurrent=1);
 SELECT CAST(SCOPE_IDENTITY() AS INT) BuildRequestID;
 COMMIT;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_List_sp @UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 SELECT b.BuildRequestID,b.ProjectID,p.ProjectName,b.RequestedBy,b.Remarks,b.Status,b.RequestedDate,b.ReviewedBy,b.ReviewedDate,b.ReviewRemarks,(SELECT COUNT(*) FROM MobileCode_BuildAttempt a WHERE a.BuildRequestID=b.BuildRequestID) AS AttemptCount FROM MobileCode_BuildRequest b JOIN MobileCode_Project p ON p.ProjectID=b.ProjectID WHERE @RoleName=N'Admin' OR EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=b.ProjectID AND pm.UserID=@UserID) ORDER BY b.BuildRequestID DESC;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Review_sp @BuildRequestID INT,@AdminUserID INT,@Status NVARCHAR(20),@Remarks NVARCHAR(1000)=NULL AS
BEGIN SET NOCOUNT ON;
 IF @Status NOT IN(N'Approved',N'Rejected') THROW 50400,N'Invalid review status.',1;
 UPDATE MobileCode_BuildRequest SET Status=@Status,ReviewedBy=@AdminUserID,ReviewedDate=SYSUTCDATETIME(),ReviewRemarks=@Remarks WHERE BuildRequestID=@BuildRequestID AND Status=N'Pending';
 IF @@ROWCOUNT=0 THROW 50409,N'Only pending requests can be reviewed.',1;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Start_sp @BuildRequestID INT,@AdminUserID INT AS
BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 DECLARE @ProjectID INT;
 BEGIN TRAN;
 SELECT @ProjectID=ProjectID FROM MobileCode_BuildRequest WITH(UPDLOCK,HOLDLOCK)
 WHERE BuildRequestID=@BuildRequestID AND Status IN(N'Approved',N'Failed');
 IF @ProjectID IS NULL
 BEGIN ROLLBACK; THROW 50409,N'An approved or previously failed request is required.',1; END;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID AND StatusCode=N'APPLICATION_COMPLETED')
 OR NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0)
 OR EXISTS(SELECT 1 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID
           WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (ss.StatusCode IS NULL OR ss.StatusCode<>N'SCREEN_COMPLETED'))
 OR EXISTS(SELECT 1 FROM MobileCode_Screen s WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0
           AND NOT EXISTS(SELECT 1 FROM MobileCode_FunctionalTestResult t
                          WHERE t.ScreenID=s.ScreenID AND t.Result=N'PASS'
                          AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=s.ScreenID)))
 BEGIN ROLLBACK; THROW 51042,N'Build blocked: application, screens and latest functional tests must all be completed.',1; END;
 UPDATE MobileCode_BuildRequest SET Status=N'Building' WHERE BuildRequestID=@BuildRequestID AND Status IN(N'Approved',N'Failed');
 IF @@ROWCOUNT<>1
 BEGIN ROLLBACK; THROW 50409,N'Build request state changed.',1; END;
 DECLARE @AttemptNumber INT;
 SELECT @AttemptNumber=ISNULL(MAX(AttemptNumber),0)+1 FROM MobileCode_BuildAttempt WITH(UPDLOCK,HOLDLOCK) WHERE BuildRequestID=@BuildRequestID;
 INSERT INTO MobileCode_BuildAttempt(BuildRequestID,AttemptNumber,StartedBy,Status)
 VALUES(@BuildRequestID,@AttemptNumber,@AdminUserID,N'Building');
 COMMIT;
 SELECT @ProjectID AS ProjectID;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Finish_sp @BuildRequestID INT,@Succeeded BIT AS
BEGIN
 SET NOCOUNT ON;
 UPDATE MobileCode_BuildRequest SET Status=CASE WHEN @Succeeded=1 THEN N'Completed' ELSE N'Failed' END WHERE BuildRequestID=@BuildRequestID AND Status=N'Building';
 IF @@ROWCOUNT=0 THROW 50409,N'Build request is not in progress.',1;
 UPDATE MobileCode_BuildAttempt SET Status=CASE WHEN @Succeeded=1 THEN N'Completed' ELSE N'Failed' END, FinishedDate=SYSUTCDATETIME()
 WHERE AttemptID=(SELECT TOP (1) AttemptID FROM MobileCode_BuildAttempt WHERE BuildRequestID=@BuildRequestID AND Status=N'Building' ORDER BY AttemptID DESC);
END
GO

GO


-- SOURCE: database/sps/110_MobileCode_ComponentLibrary.sql
CREATE OR ALTER PROCEDURE MobileCode_Component_List_sp
 @PublishedOnly BIT = 1
AS
BEGIN
 SET NOCOUNT ON;
 -- RootComponentID: the first version of the component (its revisions share it). A project's library version uses
 -- one revision per root; components placed from an older revision follow it (component editor customizations).
 ;WITH Lineage AS (
  SELECT ComponentID,ComponentID AS RootComponentID FROM MobileCode_MasterComponent WHERE PreviousComponentID IS NULL
  UNION ALL
  SELECT c.ComponentID,l.RootComponentID FROM MobileCode_MasterComponent c JOIN Lineage l ON c.PreviousComponentID=l.ComponentID
 )
 SELECT c.ComponentID,c.ComponentKey,c.DisplayName,c.SourceType,c.PackageName,c.PackageVersion,c.AdapterKey,c.DefinitionJson,c.PublishStatus,c.UpdatedAt,
        c.PreviousComponentID,c.VersionNumber,ISNULL(l.RootComponentID,c.ComponentID) AS RootComponentID
 FROM MobileCode_MasterComponent c
 LEFT JOIN Lineage l ON l.ComponentID=c.ComponentID
 WHERE @PublishedOnly = 0 OR c.PublishStatus = 'Published'
 ORDER BY c.DisplayName, c.VersionNumber
 OPTION (MAXRECURSION 100);
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Component_Save_sp
 @ComponentKey NVARCHAR(80), @DisplayName NVARCHAR(120), @SourceType NVARCHAR(20),
 @PackageName NVARCHAR(150), @PackageVersion NVARCHAR(60), @AdapterKey NVARCHAR(80),
 @DefinitionJson NVARCHAR(MAX), @CreatedBy INT
AS
BEGIN
 SET NOCOUNT ON;
 IF @ComponentKey NOT LIKE '[A-Za-z]%' OR @ComponentKey LIKE '%[^A-Za-z0-9_]%' THROW 51001,'Invalid component key',1;
 IF @SourceType NOT IN ('BuiltIn','ThirdParty') THROW 51002,'Invalid source type',1;
 IF ISJSON(@DefinitionJson) <> 1 THROW 51003,'Invalid component JSON',1;
 IF EXISTS(SELECT 1 FROM MobileCode_MasterComponent WHERE ComponentKey=@ComponentKey AND PublishStatus='Published')
  THROW 51004,'Published components cannot be overwritten. Create a new component key/version.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_MasterComponent WHERE ComponentKey=@ComponentKey)
  UPDATE MobileCode_MasterComponent SET DisplayName=@DisplayName,SourceType=@SourceType,PackageName=@PackageName,
   PackageVersion=@PackageVersion,AdapterKey=@AdapterKey,DefinitionJson=@DefinitionJson,UpdatedAt=SYSUTCDATETIME()
  WHERE ComponentKey=@ComponentKey;
 ELSE
  INSERT INTO MobileCode_MasterComponent(ComponentKey,DisplayName,SourceType,PackageName,PackageVersion,AdapterKey,DefinitionJson,CreatedBy)
  VALUES(@ComponentKey,@DisplayName,@SourceType,@PackageName,@PackageVersion,@AdapterKey,@DefinitionJson,@CreatedBy);
 SELECT ComponentID,ComponentKey,PublishStatus FROM MobileCode_MasterComponent WHERE ComponentKey=@ComponentKey;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Component_Publish_sp
 @ComponentID INT
AS
BEGIN
 SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_MasterComponent WHERE ComponentID=@ComponentID) THROW 51005,'Component not found',1;
 UPDATE MobileCode_MasterComponent SET PublishStatus='Published',UpdatedAt=SYSUTCDATETIME() WHERE ComponentID=@ComponentID;
END;
GO

-- Create a new draft revision; published source is never modified.
CREATE OR ALTER PROCEDURE MobileCode_Component_CreateRevision_sp
 @SourceComponentID INT, @NewComponentKey NVARCHAR(80), @CreatedBy INT
AS
BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 IF @NewComponentKey NOT LIKE '[A-Za-z]%' OR @NewComponentKey LIKE '%[^A-Za-z0-9_]%' THROW 51021,'Invalid revision key',1;
 BEGIN TRANSACTION;
 DECLARE @Version INT;
 SELECT @Version=VersionNumber FROM MobileCode_MasterComponent WITH (UPDLOCK,HOLDLOCK)
 WHERE ComponentID=@SourceComponentID AND PublishStatus='Published';
 IF @Version IS NULL BEGIN ROLLBACK; THROW 51022,'Source component must be published',1; END;
 IF EXISTS(SELECT 1 FROM MobileCode_MasterComponent WHERE ComponentKey=@NewComponentKey)
 BEGIN ROLLBACK; THROW 51023,'Revision key already exists',1; END;
 INSERT INTO MobileCode_MasterComponent
 (ComponentKey,DisplayName,SourceType,PackageName,PackageVersion,AdapterKey,DefinitionJson,PublishStatus,CreatedBy,PreviousComponentID,VersionNumber)
 SELECT @NewComponentKey,DisplayName,SourceType,PackageName,PackageVersion,AdapterKey,DefinitionJson,'Draft',@CreatedBy,ComponentID,VersionNumber+1
 FROM MobileCode_MasterComponent WHERE ComponentID=@SourceComponentID;
 SELECT ComponentID,ComponentKey,PreviousComponentID,VersionNumber,PublishStatus
 FROM MobileCode_MasterComponent WHERE ComponentID=SCOPE_IDENTITY();
 COMMIT TRANSACTION;
END;
GO

GO


-- SOURCE: database/sps/120_MobileCode_ComponentRequest.sql
CREATE OR ALTER PROCEDURE MobileCode_ComponentRequest_List_sp
 @UserID INT, @RoleName NVARCHAR(50)
AS
BEGIN
 SET NOCOUNT ON;
 SELECT r.ComponentRequestID,r.ProjectID,p.ProjectName,r.RequestedBy,r.ComponentName,r.Purpose,
 r.Requirements,r.ThirdPartyPackage,r.Status,r.AdminRemarks,r.ComponentID,r.RequestedAt,r.ReviewedAt
 FROM MobileCode_ComponentRequest r
 JOIN MobileCode_Project p ON p.ProjectID=r.ProjectID
 WHERE (@RoleName=N'Admin' OR (@RoleName=N'Project Manager' AND EXISTS(
  SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=r.ProjectID AND pm.UserID=@UserID)))
 ORDER BY r.RequestedAt DESC,r.ComponentRequestID DESC;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ComponentRequest_Create_sp
 @ProjectID INT,@UserID INT,@ComponentName NVARCHAR(120),@Purpose NVARCHAR(1000),
 @Requirements NVARCHAR(MAX),@ThirdPartyPackage NVARCHAR(150)=NULL
AS
BEGIN
 SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID)
  THROW 51201,'Project Manager is not assigned to this project',1;
 INSERT INTO MobileCode_ComponentRequest(ProjectID,RequestedBy,ComponentName,Purpose,Requirements,ThirdPartyPackage)
 VALUES(@ProjectID,@UserID,@ComponentName,@Purpose,@Requirements,@ThirdPartyPackage);
 SELECT ComponentRequestID,Status FROM MobileCode_ComponentRequest WHERE ComponentRequestID=SCOPE_IDENTITY();
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ComponentRequest_Review_sp
 @ComponentRequestID INT,@AdminUserID INT,@Status NVARCHAR(20),@Remarks NVARCHAR(1000),@ComponentID INT=NULL
AS
BEGIN
 SET NOCOUNT ON;
 IF @Status NOT IN(N'Approved',N'Rejected') THROW 51202,'Invalid review status',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_User WHERE UserID=@AdminUserID AND RoleName=N'Admin')
  THROW 51203,'Admin role required',1;
 IF @Status=N'Approved' AND (@ComponentID IS NULL OR NOT EXISTS(
  SELECT 1 FROM MobileCode_MasterComponent WHERE ComponentID=@ComponentID AND PublishStatus=N'Published'))
  THROW 51204,'Approval requires an existing published component',1;
 IF @Status=N'Rejected' AND NULLIF(LTRIM(RTRIM(@Remarks)),N'') IS NULL
  THROW 51205,'Rejection reason required',1;
 UPDATE MobileCode_ComponentRequest SET Status=@Status,AdminRemarks=@Remarks,ReviewedBy=@AdminUserID,
  ComponentID=CASE WHEN @Status=N'Approved' THEN @ComponentID ELSE NULL END,ReviewedAt=SYSUTCDATETIME()
 WHERE ComponentRequestID=@ComponentRequestID AND Status=N'Pending';
 IF @@ROWCOUNT<>1 THROW 51206,'Request not found or already reviewed',1;
END;
GO

GO


-- SOURCE: database/sps/130_MobileCode_ComponentLibraryReleases.sql
-- Increment 38. Execute table script 008 first.
CREATE OR ALTER PROCEDURE dbo.MobileCode_ComponentRelease_List_sp
AS
BEGIN
 SET NOCOUNT ON;
 SELECT r.ReleaseID,r.VersionLabel,r.ReleaseNotes,r.PublishedAt,r.PublishedBy,COUNT(i.ComponentID) AS ComponentCount
 FROM dbo.MobileCode_ComponentLibraryRelease r
 LEFT JOIN dbo.MobileCode_ComponentLibraryReleaseItem i ON i.ReleaseID=r.ReleaseID
 GROUP BY r.ReleaseID,r.VersionLabel,r.ReleaseNotes,r.PublishedAt,r.PublishedBy
 ORDER BY r.ReleaseID DESC;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ComponentRelease_Publish_sp
 @VersionLabel NVARCHAR(40), @ReleaseNotes NVARCHAR(1000), @PublishedBy INT
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF NULLIF(LTRIM(RTRIM(@VersionLabel)),'') IS NULL THROW 51100,'Version label required',1;
 BEGIN TRANSACTION;
 IF EXISTS(SELECT 1 FROM dbo.MobileCode_ComponentLibraryRelease WITH(UPDLOCK,HOLDLOCK) WHERE VersionLabel=@VersionLabel)
 BEGIN ROLLBACK; THROW 51101,'Library version already exists',1; END;
 INSERT INTO dbo.MobileCode_ComponentLibraryRelease(VersionLabel,ReleaseNotes,PublishedBy) VALUES(@VersionLabel,@ReleaseNotes,@PublishedBy);
 DECLARE @ReleaseID INT=SCOPE_IDENTITY();
 -- Latest published revision per component lineage. Historical definitions are copied, not referenced dynamically.
 ;WITH Lineage AS (
  SELECT c.ComponentID,c.PreviousComponentID,c.ComponentID AS RootID FROM dbo.MobileCode_MasterComponent c WHERE c.PreviousComponentID IS NULL
  UNION ALL
  SELECT c.ComponentID,c.PreviousComponentID,l.RootID FROM dbo.MobileCode_MasterComponent c JOIN Lineage l ON c.PreviousComponentID=l.ComponentID
 ), Ranked AS (
  SELECT c.ComponentID,c.DefinitionJson,ROW_NUMBER() OVER(PARTITION BY l.RootID ORDER BY c.VersionNumber DESC,c.ComponentID DESC) rn
  FROM dbo.MobileCode_MasterComponent c JOIN Lineage l ON c.ComponentID=l.ComponentID WHERE c.PublishStatus='Published'
 )
 INSERT INTO dbo.MobileCode_ComponentLibraryReleaseItem(ReleaseID,ComponentID,DefinitionJson)
 SELECT @ReleaseID,ComponentID,DefinitionJson FROM Ranked WHERE rn=1 OPTION(MAXRECURSION 100);
 IF @@ROWCOUNT=0 BEGIN ROLLBACK; THROW 51102,'Publish at least one component first',1; END;
 COMMIT;
 SELECT @ReleaseID AS ReleaseID,@VersionLabel AS VersionLabel;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ComponentRelease_Items_sp @ReleaseID INT
AS
BEGIN
 SET NOCOUNT ON;
 ;WITH Lineage AS (
  SELECT ComponentID,ComponentID AS RootComponentID FROM dbo.MobileCode_MasterComponent WHERE PreviousComponentID IS NULL
  UNION ALL
  SELECT c.ComponentID,l.RootComponentID FROM dbo.MobileCode_MasterComponent c JOIN Lineage l ON c.PreviousComponentID=l.ComponentID
 )
 SELECT c.ComponentID,c.ComponentKey,c.DisplayName,c.SourceType,c.PackageName,c.PackageVersion,c.AdapterKey,
 i.DefinitionJson,c.PublishStatus,c.VersionNumber,r.VersionLabel,ISNULL(l.RootComponentID,c.ComponentID) AS RootComponentID
 FROM dbo.MobileCode_ComponentLibraryReleaseItem i
 JOIN dbo.MobileCode_MasterComponent c ON c.ComponentID=i.ComponentID
 JOIN dbo.MobileCode_ComponentLibraryRelease r ON r.ReleaseID=i.ReleaseID
 LEFT JOIN Lineage l ON l.ComponentID=c.ComponentID
 WHERE i.ReleaseID=@ReleaseID ORDER BY c.DisplayName
 OPTION (MAXRECURSION 100);
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectComponentRelease_Get_sp @ProjectID INT
AS
BEGIN
 SET NOCOUNT ON;
 SELECT p.ProjectID,p.ReleaseID,r.VersionLabel,p.AssignedAt
 FROM dbo.MobileCode_ProjectComponentRelease p JOIN dbo.MobileCode_ComponentLibraryRelease r ON r.ReleaseID=p.ReleaseID
 WHERE p.ProjectID=@ProjectID;
END;
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectComponentRelease_Set_sp @ProjectID INT,@ReleaseID INT,@ChangedBy INT
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF NOT EXISTS(SELECT 1 FROM dbo.MobileCode_ComponentLibraryRelease WHERE ReleaseID=@ReleaseID) THROW 51103,'Unknown library version',1;
 BEGIN TRANSACTION;
 DECLARE @Old INT;
 SELECT @Old=ReleaseID FROM dbo.MobileCode_ProjectComponentRelease WITH(UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID;
 IF @Old IS NULL INSERT INTO dbo.MobileCode_ProjectComponentRelease(ProjectID,ReleaseID,AssignedBy) VALUES(@ProjectID,@ReleaseID,@ChangedBy);
 ELSE UPDATE dbo.MobileCode_ProjectComponentRelease SET ReleaseID=@ReleaseID,AssignedBy=@ChangedBy,AssignedAt=SYSUTCDATETIME() WHERE ProjectID=@ProjectID;
 IF @Old IS NULL OR @Old<>@ReleaseID
 INSERT INTO dbo.MobileCode_ProjectComponentReleaseHistory(ProjectID,FromReleaseID,ToReleaseID,ChangedBy) VALUES(@ProjectID,@Old,@ReleaseID,@ChangedBy);
 COMMIT;
END;
GO

GO


-- SOURCE: database/sps/210_MobileCode_ProjectSqlObjectMap_sp.sql
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlObjectMap_Listsp @ProjectID INT
AS BEGIN SET NOCOUNT ON;
 SELECT m.MapID,m.ProjectID,m.OperationID,m.DataSourceName,m.IsActive,o.OperationKey,o.ProcedureName,o.Environment,o.AccessType,
        m.ConnectionID,c.DataSourceName AS ConnectionName,c.DatabaseName AS ConnectionDatabase
 FROM MobileCode_ProjectSqlObjectMap m
 JOIN MobileCode_GatewayOperation o ON o.OperationID=m.OperationID
 LEFT JOIN MobileCode_ProjectSqlConnection c ON c.ConnectionID=m.ConnectionID
 WHERE m.ProjectID=@ProjectID AND m.IsActive=1 ORDER BY m.DataSourceName;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlObjectMap_Savesp
 @ProjectID INT,@OperationID INT,@DataSourceName NVARCHAR(100),@UserID INT,@ConnectionID INT=NULL
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF @ConnectionID IS NOT NULL AND NOT EXISTS(SELECT 1 FROM MobileCode_ProjectSqlConnection WHERE ConnectionID=@ConnectionID AND ProjectID=@ProjectID AND IsActive=1)
  THROW 51003,'The SQL connection does not belong to this project or is inactive.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_GatewayOperation WHERE OperationID=@OperationID)
  THROW 51001,'Registered SQL operation does not exist.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_ProjectSqlObjectMap WHERE ProjectID=@ProjectID AND DataSourceName=@DataSourceName AND OperationID<>@OperationID)
  THROW 51002,'Data source name is already used in this project.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_ProjectSqlObjectMap WHERE ProjectID=@ProjectID AND OperationID=@OperationID)
  UPDATE MobileCode_ProjectSqlObjectMap SET DataSourceName=@DataSourceName,ConnectionID=@ConnectionID,IsActive=1 WHERE ProjectID=@ProjectID AND OperationID=@OperationID;
 ELSE INSERT MobileCode_ProjectSqlObjectMap(ProjectID,OperationID,DataSourceName,ConnectionID,CreatedBy) VALUES(@ProjectID,@OperationID,@DataSourceName,@ConnectionID,@UserID);
 EXEC MobileCode_ProjectSqlObjectMap_Listsp @ProjectID;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlObjectMap_Removesp @ProjectID INT,@OperationID INT
AS BEGIN SET NOCOUNT ON;
 UPDATE MobileCode_ProjectSqlObjectMap SET IsActive=0 WHERE ProjectID=@ProjectID AND OperationID=@OperationID;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlObjectMap_Checksp @ProjectID INT,@OperationID INT
AS BEGIN SET NOCOUNT ON;
 SELECT CAST(CASE WHEN EXISTS(SELECT 1 FROM MobileCode_ProjectSqlObjectMap WHERE ProjectID=@ProjectID AND OperationID=@OperationID AND IsActive=1) THEN 1 ELSE 0 END AS BIT) AS Allowed;
END;
GO

GO


-- SOURCE: database/sps/220_MobileCode_ProjectSqlConnection_sp.sql
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlConnection_Listsp @ProjectID INT AS
BEGIN SET NOCOUNT ON;
SELECT ConnectionID,ProjectID,DataSourceName,ServerName,PortNumber,DatabaseName,LoginName,EncryptConnection,TrustServerCertificate,IsActive,CreatedOn
FROM MobileCode_ProjectSqlConnection WHERE ProjectID=@ProjectID ORDER BY DataSourceName;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlConnection_Savesp
@ProjectID INT,@DataSourceName NVARCHAR(100),@ServerName NVARCHAR(255),@PortNumber INT,@DatabaseName NVARCHAR(128),@LoginName NVARCHAR(128),@PasswordEncrypted NVARCHAR(MAX),@EncryptConnection BIT,@TrustServerCertificate BIT,@CreatedBy INT
AS BEGIN SET NOCOUNT ON;
INSERT INTO MobileCode_ProjectSqlConnection(ProjectID,DataSourceName,ServerName,PortNumber,DatabaseName,LoginName,PasswordEncrypted,EncryptConnection,TrustServerCertificate,CreatedBy)
VALUES(@ProjectID,@DataSourceName,@ServerName,@PortNumber,@DatabaseName,@LoginName,@PasswordEncrypted,@EncryptConnection,@TrustServerCertificate,@CreatedBy);
SELECT CAST(SCOPE_IDENTITY() AS INT) AS ConnectionID;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlConnection_GetSecretsp @ProjectID INT,@ConnectionID INT AS
BEGIN SET NOCOUNT ON;
SELECT ConnectionID,ServerName,PortNumber,DatabaseName,LoginName,PasswordEncrypted,EncryptConnection,TrustServerCertificate
FROM MobileCode_ProjectSqlConnection WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID AND IsActive=1;
END;
GO

GO


-- SOURCE: database/sps/230_MobileCode_ProjectApiEndpoint_sp.sql
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectApiEndpoint_Updatesp
    @ProjectID INT,
    @ApiBaseUrlDev NVARCHAR(400) = NULL,
    @ApiBaseUrlTest NVARCHAR(400) = NULL,
    @ApiBaseUrlProd NVARCHAR(400) = NULL,
    @UserName NVARCHAR(100),
    @CorrelationID NVARCHAR(64) = NULL,
    @ClientIP NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID AND IsDeleted=0)
        THROW 50404, N'Project not found.', 1;
    BEGIN TRANSACTION;
        UPDATE MobileCode_Project SET
            ApiBaseUrlDev=NULLIF(LTRIM(RTRIM(@ApiBaseUrlDev)),N''),
            ApiBaseUrlTest=NULLIF(LTRIM(RTRIM(@ApiBaseUrlTest)),N''),
            ApiBaseUrlProd=NULLIF(LTRIM(RTRIM(@ApiBaseUrlProd)),N''),
            UpdatedBy=@UserName, UpdatedDate=SYSUTCDATETIME()
        WHERE ProjectID=@ProjectID;
        EXEC MobileCode_AuditLog_Insertsp
            @ModuleName=N'ProjectAPI', @ActionName=N'Update',
            @UserName=@UserName, @CorrelationID=@CorrelationID,
            @EntityType=N'Project', @EntityID=@ProjectID,
            @ProjectID=@ProjectID,
            @Details=N'Project API endpoint configuration updated',
            @ClientIP=@ClientIP;
    COMMIT TRANSACTION;
    EXEC MobileCode_Project_GetByIdsp @ProjectID=@ProjectID;
END
GO

GO


-- SOURCE: database/sps/240_MobileCode_GatewayProjectConnection_sp.sql
-- V9 Increment 4: registered operations run on the project's own SQL connection.
-- Returns the project mapping of an operation and the active project connection it names (ConnectionID).
-- ConnectionID comes back NULL when the mapping names no connection or it is inactive:
-- the gateway then uses the legacy GATEWAY_<ENV>_DB_* database.
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlObjectMap_ResolveConnectionsp
@ProjectID INT,@OperationID INT
AS BEGIN SET NOCOUNT ON;
SELECT m.MapID,m.DataSourceName,c.ConnectionID,c.DataSourceName AS ConnectionName,c.ServerName,c.PortNumber,c.DatabaseName,c.LoginName,c.PasswordEncrypted,c.EncryptConnection,c.TrustServerCertificate
FROM MobileCode_ProjectSqlObjectMap m
LEFT JOIN MobileCode_ProjectSqlConnection c ON c.ConnectionID=m.ConnectionID AND c.ProjectID=m.ProjectID AND c.IsActive=1
WHERE m.ProjectID=@ProjectID AND m.OperationID=@OperationID AND m.IsActive=1;
END;
GO

GO


-- SOURCE: database/sps/260_MobileCode_ProjectIcon_sp.sql
CREATE OR ALTER PROCEDURE MobileCode_ProjectIcon_List_sp @ProjectID INT AS
BEGIN
 SET NOCOUNT ON;
 SELECT ProjectIconID,ProjectID,IconName,SourceType,SourceLibrary,SourceIconName,CreatedOn FROM MobileCode_ProjectIcon WHERE ProjectID=@ProjectID AND IsActive=1 ORDER BY IconName;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectIcon_Add_sp @ProjectID INT,@IconName NVARCHAR(100),@SourceLibrary NVARCHAR(80),@SourceIconName NVARCHAR(120),@CreatedBy NVARCHAR(100) AS
BEGIN
 SET NOCOUNT ON;
 IF @SourceLibrary <> 'bootstrap' THROW 52601,'Unsupported library.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_ProjectIcon WHERE ProjectID=@ProjectID AND IconName=@IconName) THROW 52602,'Icon name already exists.',1;
 INSERT MobileCode_ProjectIcon(ProjectID,IconName,SourceType,SourceLibrary,SourceIconName,CreatedBy) VALUES(@ProjectID,@IconName,'library',@SourceLibrary,@SourceIconName,@CreatedBy);
 SELECT ProjectIconID,IconName,SourceLibrary,SourceIconName FROM MobileCode_ProjectIcon WHERE ProjectIconID=SCOPE_IDENTITY();
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectIcon_Remove_sp @ProjectID INT,@ProjectIconID INT AS
BEGIN
 SET NOCOUNT ON;
 UPDATE MobileCode_ProjectIcon SET IsActive=0 WHERE ProjectID=@ProjectID AND ProjectIconID=@ProjectIconID;
 SELECT @@ROWCOUNT AS Affected;
END;
GO

GO


-- SOURCE: database/sps/270_MobileCode_ProjectAllowedProcedure_sp.sql
-- Deploy on RNLCS metadata database. Use GO-aware SQL deployment tooling.
-- Table: tables/271_MobileCode_ProjectAllowedProcedure.sql
CREATE OR ALTER PROCEDURE MobileCode_ProjectAllowedProcedure_List_sp @ProjectID INT AS
BEGIN SET NOCOUNT ON;
 SELECT AllowedProcedureID,ProjectID,ConnectionID,SchemaName,ProcedureName,ChangedBy,ChangedOn
 FROM MobileCode_ProjectAllowedProcedure WHERE ProjectID=@ProjectID ORDER BY SchemaName,ProcedureName;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectAllowedProcedure_Save_sp
 @ProjectID INT,@ConnectionID INT,@SchemaName NVARCHAR(128),@ProcedureName NVARCHAR(128),@ChangedBy INT AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS (SELECT 1 FROM MobileCode_ProjectSqlConnection WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID)
 THROW 50001,'SQL connection does not belong to project.',1;
 IF NOT EXISTS (SELECT 1 FROM MobileCode_ProjectAllowedProcedure WITH (UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID AND SchemaName=@SchemaName AND ProcedureName=@ProcedureName)
 INSERT MobileCode_ProjectAllowedProcedure(ProjectID,ConnectionID,SchemaName,ProcedureName,ChangedBy)
 VALUES(@ProjectID,@ConnectionID,@SchemaName,@ProcedureName,@ChangedBy);
END
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectAllowedProcedure_Remove_sp
 @ProjectID INT,@ConnectionID INT,@SchemaName NVARCHAR(128),@ProcedureName NVARCHAR(128) AS
BEGIN SET NOCOUNT ON;
 DELETE FROM MobileCode_ProjectAllowedProcedure WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID AND SchemaName=@SchemaName AND ProcedureName=@ProcedureName;
END
GO

GO


-- SOURCE: database/sps/280_MobileCode_ProjectPermission_sp.sql
-- Run against RNLCS metadata DB. All writes via stored procedures.
-- Table: tables/280_MobileCode_ProjectPermission.sql
CREATE OR ALTER PROCEDURE MobileCode_ProjectPermission_Get_sp @ProjectID INT AS
BEGIN
 SET NOCOUNT ON;
 SELECT ProjectID,SettingsJson,UpdatedBy,UpdatedOn FROM MobileCode_ProjectPermission WHERE ProjectID=@ProjectID;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectPermission_Save_sp
 @ProjectID INT,@SettingsJson NVARCHAR(MAX),@UpdatedBy INT AS
BEGIN
 SET NOCOUNT ON;
 IF ISJSON(@SettingsJson)<>1 THROW 50010,'Invalid permission settings JSON',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID)
   THROW 50011,'Project not found',1;
 UPDATE MobileCode_ProjectPermission WITH(UPDLOCK,SERIALIZABLE)
 SET SettingsJson=@SettingsJson,UpdatedBy=@UpdatedBy,UpdatedOn=SYSUTCDATETIME()
 WHERE ProjectID=@ProjectID;
 IF @@ROWCOUNT=0
 INSERT INTO MobileCode_ProjectPermission(ProjectID,SettingsJson,UpdatedBy)
 VALUES(@ProjectID,@SettingsJson,@UpdatedBy);
 SELECT ProjectID,SettingsJson,UpdatedOn FROM MobileCode_ProjectPermission WHERE ProjectID=@ProjectID;
END
GO

GO


-- SOURCE: database/sps/290_MobileCode_ProjectSqlConnection_Manage_sp.sql
-- Increment 26: project-scoped SQL connection management.
-- Deploy after 220 and 270. No direct SQL access from mobile clients.
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlConnection_Updatesp
 @ProjectID INT,@ConnectionID INT,@DataSourceName NVARCHAR(100),@ServerName NVARCHAR(255),@PortNumber INT,@DatabaseName NVARCHAR(128),@LoginName NVARCHAR(128),@PasswordEncrypted NVARCHAR(MAX),@EncryptConnection BIT,@TrustServerCertificate BIT
AS BEGIN
 SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectSqlConnection WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID AND IsActive=1)
  THROW 50101,'Active project connection not found.',1;
 UPDATE MobileCode_ProjectSqlConnection
 SET DataSourceName=@DataSourceName,ServerName=@ServerName,PortNumber=@PortNumber,DatabaseName=@DatabaseName,LoginName=@LoginName,PasswordEncrypted=@PasswordEncrypted,EncryptConnection=@EncryptConnection,TrustServerCertificate=@TrustServerCertificate
 WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID AND IsActive=1;
 SELECT ConnectionID FROM MobileCode_ProjectSqlConnection WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlConnection_Removesp @ProjectID INT,@ConnectionID INT
AS BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 BEGIN TRANSACTION;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectSqlConnection WITH (UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID AND IsActive=1)
 BEGIN ROLLBACK; THROW 50102,'Active project connection not found.',1; END;
 IF EXISTS(SELECT 1 FROM MobileCode_ProjectAllowedProcedure WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID)
 BEGIN ROLLBACK; THROW 50103,'Cannot remove: stored procedures are allowed on this connection.',1; END;
 IF EXISTS(SELECT 1 FROM MobileCode_ProjectSqlObjectMap WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID)
 BEGIN ROLLBACK; THROW 50104,'Cannot remove: SQL operations are mapped to this connection.',1; END;
 UPDATE MobileCode_ProjectSqlConnection SET IsActive=0 WHERE ProjectID=@ProjectID AND ConnectionID=@ConnectionID;
 COMMIT TRANSACTION;
END
GO

GO


-- SOURCE: database/sps/300_MobileCode_ProjectSqlConnection_ActiveOnly_sp.sql
-- Increment 28: active project SQL connections only. Execute against Studio metadata database.
CREATE OR ALTER PROCEDURE MobileCode_ProjectSqlConnection_Listsp @ProjectID INT AS
BEGIN
 SET NOCOUNT ON;
 SELECT ConnectionID,ProjectID,DataSourceName,ServerName,PortNumber,DatabaseName,LoginName,EncryptConnection,TrustServerCertificate,IsActive,CreatedOn
 FROM MobileCode_ProjectSqlConnection
 WHERE ProjectID=@ProjectID AND IsActive=1
 ORDER BY DataSourceName;
END;
GO
-- GetSecretsp already requires IsActive=1 in migration 220.

GO


-- SOURCE: database/sps/310_MobileCode_ProjectTransfer_Import_sp.sql
/* Increment 47: create-only atomic import. Requires an existing matching target component release.
   No SQL connection credentials, users, endpoint URLs or external SQL objects are imported. */
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectTransfer_Import_sp
 @Payload NVARCHAR(MAX), @TargetProjectName NVARCHAR(150), @TargetReleaseID INT,
 @UserName NVARCHAR(100), @CorrelationID NVARCHAR(64)=NULL, @ClientIP NVARCHAR(64)=NULL
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF ISJSON(@Payload)<>1 THROW 51400,'Invalid transfer payload',1;
 IF NULLIF(LTRIM(RTRIM(@TargetProjectName)),N'') IS NULL THROW 51400,'Project name required',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.MobileCode_ComponentLibraryRelease WHERE ReleaseID=@TargetReleaseID) THROW 51400,'Target component release not found',1;
 IF EXISTS(SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectName=@TargetProjectName AND IsDeleted=0) THROW 51409,'Target project already exists; overwrite is not supported',1;
 IF (SELECT COUNT(*) FROM OPENJSON(@Payload,'$.screens'))>300 THROW 51400,'Too many screens',1;
 IF EXISTS(SELECT 1 FROM OPENJSON(@Payload,'$.screens') WITH(screenName NVARCHAR(150) '$.screenName') GROUP BY LOWER(screenName) HAVING COUNT(*)>1) THROW 51400,'Duplicate screen names',1;
 IF EXISTS(SELECT 1 FROM OPENJSON(@Payload,'$.screens') WITH(screenName NVARCHAR(150) '$.screenName') WHERE NULLIF(LTRIM(RTRIM(screenName)),N'') IS NULL) THROW 51400,'Invalid screen name',1;
 BEGIN TRANSACTION;
  INSERT INTO dbo.MobileCode_Project(ProjectName,Description,CurrentVersion,Status,AppDisplayName,ExpoSlug,AndroidPackage,ThemePrimaryColor,CreatedBy)
  VALUES(@TargetProjectName,N'Imported project metadata',N'0.1.0',N'Draft',LEFT(JSON_VALUE(@Payload,'$.project.appDisplayName'),100),LEFT(JSON_VALUE(@Payload,'$.project.expoSlug'),100),LEFT(JSON_VALUE(@Payload,'$.project.androidPackage'),150),LEFT(JSON_VALUE(@Payload,'$.project.themePrimaryColor'),7),@UserName);
  DECLARE @ProjectID INT=CONVERT(INT,SCOPE_IDENTITY());
  INSERT INTO dbo.MobileCode_ProjectComponentRelease(ProjectID,ReleaseID,AssignedBy) VALUES(@ProjectID,@TargetReleaseID,0);
  INSERT INTO dbo.MobileCode_ProjectVersion(ProjectID,VersionNumber,ReleaseNotes,CreatedBy) VALUES(@ProjectID,N'0.1.0',N'Imported metadata',@UserName);
  INSERT INTO dbo.MobileCode_Screen(ProjectID,ScreenName,ScreenType,Status,IsAppStartScreen,LandingConfigJson,DesignJson,CurrentDesignVersionNo,CreatedBy)
  SELECT @ProjectID,s.screenName,CASE WHEN s.screenType=N'AnimatedLanding' THEN N'AnimatedLanding' ELSE N'Screen' END,
         N'Draft',CASE WHEN s.isAppStartScreen=1 THEN 1 ELSE 0 END,s.landingConfig,s.design,
         CASE WHEN s.design IS NOT NULL THEN 1 ELSE NULL END,@UserName
  FROM OPENJSON(@Payload,'$.screens') WITH(
   screenName NVARCHAR(150) '$.screenName',screenType NVARCHAR(30) '$.screenType',
   isAppStartScreen BIT '$.isAppStartScreen',landingConfig NVARCHAR(MAX) '$.landingConfig' AS JSON,
   design NVARCHAR(MAX) '$.design' AS JSON) s;
  INSERT INTO dbo.MobileCode_ScreenDesignVersion(ScreenID,VersionNo,SchemaVersion,DesignJson,Comment,CreatedBy)
  SELECT ScreenID,1,COALESCE(JSON_VALUE(DesignJson,'$.schemaVersion'),N'1.0'),DesignJson,N'Imported from project transfer',@UserName
  FROM dbo.MobileCode_Screen WHERE ProjectID=@ProjectID AND DesignJson IS NOT NULL;
  EXEC dbo.MobileCode_AuditLog_Insertsp @ModuleName=N'ProjectTransfer',@ActionName=N'Import',@UserName=@UserName,
   @CorrelationID=@CorrelationID,@EntityType=N'Project',@EntityID=@ProjectID,@ProjectID=@ProjectID,
   @Details=N'Create-only project metadata import',@ClientIP=@ClientIP;
 COMMIT TRANSACTION;
 SELECT @ProjectID AS ProjectID,@TargetProjectName AS ProjectName;
END;
GO

GO


-- SOURCE: database/sps/320_MobileCode_ScreenGroup_sp.sql
/* Increment 58: Developer Studio organization only; no runtime navigation changes. */
-- Table: tables/320_MobileCode_ScreenGroup.sql
CREATE OR ALTER PROCEDURE dbo.MobileCode_ScreenGroup_Listsp @ProjectID INT
AS BEGIN
 SET NOCOUNT ON;
 SELECT g.ScreenGroupID,g.GroupName,g.DisplayOrder,g.ParentGroupID,COUNT(s.ScreenID) AS ScreenCount
 FROM dbo.MobileCode_ScreenGroup g LEFT JOIN dbo.MobileCode_Screen s ON s.ScreenGroupID=g.ScreenGroupID AND s.ProjectID=g.ProjectID AND s.IsDeleted=0
 WHERE g.ProjectID=@ProjectID GROUP BY g.ScreenGroupID,g.GroupName,g.DisplayOrder,g.ParentGroupID
 ORDER BY g.DisplayOrder,g.GroupName;
 SELECT s.ScreenID,s.ScreenName,s.ScreenGroupID,s.Status FROM dbo.MobileCode_Screen s
 WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 ORDER BY s.ScreenName;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ScreenGroup_Savesp
 @ProjectID INT,@ScreenGroupID INT=NULL,@GroupName NVARCHAR(100),@DisplayOrder INT=0,@ParentGroupID INT=NULL
AS BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 SET @GroupName=LTRIM(RTRIM(@GroupName));
 IF @GroupName IS NULL OR LEN(@GroupName)=0 THROW 51001,'Group name is required.',1;
 IF NOT EXISTS(SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID=@ProjectID) THROW 51002,'Project not found.',1;
 IF @ParentGroupID IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.MobileCode_ScreenGroup WHERE ProjectID=@ProjectID AND ScreenGroupID=@ParentGroupID)
  THROW 51007,'Parent group not found in project.',1;
 IF @ScreenGroupID IS NOT NULL AND @ParentGroupID=@ScreenGroupID THROW 51008,'A group cannot parent itself.',1;
 IF @ScreenGroupID IS NOT NULL AND @ParentGroupID IS NOT NULL
 BEGIN
  DECLARE @Ancestor INT=@ParentGroupID,@Next INT,@Depth INT=0;
  WHILE @Ancestor IS NOT NULL
  BEGIN
   IF @Ancestor=@ScreenGroupID THROW 51009,'Circular group hierarchy is not allowed.',1;
   SELECT @Next=ParentGroupID FROM dbo.MobileCode_ScreenGroup WHERE ProjectID=@ProjectID AND ScreenGroupID=@Ancestor;
   SET @Ancestor=@Next; SET @Depth=@Depth+1;
   IF @Depth>100 THROW 51010,'Group nesting exceeds safe depth.',1;
  END
 END
 IF @ScreenGroupID IS NULL
 BEGIN
  INSERT dbo.MobileCode_ScreenGroup(ProjectID,GroupName,DisplayOrder,ParentGroupID) VALUES(@ProjectID,@GroupName,@DisplayOrder,@ParentGroupID);
  SET @ScreenGroupID=SCOPE_IDENTITY();
 END
 ELSE BEGIN
  UPDATE dbo.MobileCode_ScreenGroup SET GroupName=@GroupName,DisplayOrder=@DisplayOrder,ParentGroupID=@ParentGroupID
  WHERE ScreenGroupID=@ScreenGroupID AND ProjectID=@ProjectID;
  IF @@ROWCOUNT=0 THROW 51003,'Group not found in project.',1;
 END
 SELECT ScreenGroupID,GroupName,DisplayOrder,ParentGroupID FROM dbo.MobileCode_ScreenGroup WHERE ScreenGroupID=@ScreenGroupID;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ScreenGroup_Assignsp
 @ProjectID INT,@ScreenID INT,@ScreenGroupID INT=NULL
AS BEGIN
 SET NOCOUNT ON;
 IF @ScreenGroupID IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.MobileCode_ScreenGroup WHERE ProjectID=@ProjectID AND ScreenGroupID=@ScreenGroupID)
  THROW 51004,'Target group does not belong to this project.',1;
 UPDATE dbo.MobileCode_Screen SET ScreenGroupID=@ScreenGroupID WHERE ScreenID=@ScreenID AND ProjectID=@ProjectID AND IsDeleted=0;
 IF @@ROWCOUNT=0 THROW 51005,'Screen not found in project.',1;
 SELECT @ScreenID AS ScreenID,@ScreenGroupID AS ScreenGroupID;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ScreenGroup_Deletesp @ProjectID INT,@ScreenGroupID INT
AS BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRAN;
 IF NOT EXISTS(SELECT 1 FROM dbo.MobileCode_ScreenGroup WITH(UPDLOCK) WHERE ProjectID=@ProjectID AND ScreenGroupID=@ScreenGroupID)
 BEGIN ROLLBACK; THROW 51006,'Group not found in project.',1; END;
 DECLARE @ParentGroupID INT;
 SELECT @ParentGroupID=ParentGroupID FROM dbo.MobileCode_ScreenGroup WHERE ProjectID=@ProjectID AND ScreenGroupID=@ScreenGroupID;
 UPDATE dbo.MobileCode_Screen SET ScreenGroupID=@ParentGroupID WHERE ProjectID=@ProjectID AND ScreenGroupID=@ScreenGroupID;
 UPDATE dbo.MobileCode_ScreenGroup SET ParentGroupID=@ParentGroupID WHERE ProjectID=@ProjectID AND ParentGroupID=@ScreenGroupID;
 DELETE dbo.MobileCode_ScreenGroup WHERE ProjectID=@ProjectID AND ScreenGroupID=@ScreenGroupID;
 COMMIT;
END
GO

GO


-- SOURCE: database/sps/330_MobileCode_AIConfig_sp.sql
/* AI configuration (single row, ConfigId = 1): read and save through stored procedures only.
   Used by AI Settings (Admin) and AI App Designer. The API key arrives already encrypted (AES-256-GCM, backend);
   NULL @EncryptedApiKey keeps the saved key. Table: 270_MobileCode_AIConfig.sql. */

CREATE OR ALTER PROCEDURE MobileCode_AIConfig_Get_sp
AS
BEGIN
    SET NOCOUNT ON;
    SELECT TOP 1 Enabled, ProjectManagerAIEnabled, Provider, ModelName, TimeoutMs, EncryptedApiKey, UpdatedAt
    FROM MobileCode_AIConfig
    WHERE ConfigId = 1;
END;
GO

CREATE OR ALTER PROCEDURE MobileCode_AIConfig_Save_sp
    @Enabled         BIT,
    @ProjectManagerAIEnabled BIT = 0,
    @Provider        VARCHAR(40),
    @ModelName       NVARCHAR(100),
    @TimeoutMs       INT,
    @EncryptedApiKey NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRANSACTION;
        UPDATE MobileCode_AIConfig WITH (UPDLOCK, HOLDLOCK)
        SET Enabled         = @Enabled,
            ProjectManagerAIEnabled = @ProjectManagerAIEnabled,
            Provider        = @Provider,
            ModelName       = @ModelName,
            TimeoutMs       = @TimeoutMs,
            EncryptedApiKey = COALESCE(@EncryptedApiKey, EncryptedApiKey),
            UpdatedAt       = SYSUTCDATETIME()
        WHERE ConfigId = 1;

        IF @@ROWCOUNT = 0
            INSERT INTO MobileCode_AIConfig (ConfigId, Enabled, ProjectManagerAIEnabled, Provider, ModelName, TimeoutMs, EncryptedApiKey)
            VALUES (1, @Enabled, @ProjectManagerAIEnabled, @Provider, @ModelName, @TimeoutMs, @EncryptedApiKey);
    COMMIT TRANSACTION;

    SELECT TOP 1 Enabled, ProjectManagerAIEnabled, Provider, ModelName, TimeoutMs, EncryptedApiKey, UpdatedAt
    FROM MobileCode_AIConfig
    WHERE ConfigId = 1;
END;
GO

GO


-- SOURCE: database/sps/340_MobileCode_DevelopmentStatus_sp.sql
/* Read lifecycle + status history; authorization is enforced in both API and SQL. */
CREATE OR ALTER PROCEDURE MobileCode_DevelopmentStatus_Get_sp
 @ProjectID INT,@ScreenID INT=NULL,@UserID INT,@RoleName NVARCHAR(50)
AS BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID AND IsDeleted=0) THROW 51001,'Project not found',1;
 IF @RoleName<>'Admin' AND NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID)
 AND NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDeveloper WHERE ProjectID=@ProjectID AND UserID=@UserID) THROW 51002,'Project access denied',1;
 IF @ScreenID IS NOT NULL AND NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ScreenID=@ScreenID AND ProjectID=@ProjectID AND IsDeleted=0) THROW 51003,'Screen not found',1;
 SELECT p.ProjectID,COALESCE(ps.StatusCode,'ANALYSIS') AS ProjectStatus,COALESCE(ps.Revision,0) AS ProjectRevision,
 (SELECT COUNT(*) FROM MobileCode_Screen s WHERE s.ProjectID=p.ProjectID AND s.IsDeleted=0) AS TotalScreens,
 (SELECT COUNT(*) FROM MobileCode_Screen s JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID WHERE s.ProjectID=p.ProjectID AND s.IsDeleted=0 AND ss.StatusCode='SCREEN_COMPLETED') AS CompletedScreens
 FROM MobileCode_Project p LEFT JOIN MobileCode_ProjectDevelopmentStatus ps ON ps.ProjectID=p.ProjectID WHERE p.ProjectID=@ProjectID;
 SELECT s.ScreenID,s.ScreenName,COALESCE(ss.StatusCode,'ANALYSIS') AS StatusCode,COALESCE(ss.Revision,0) AS Revision
 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID
 WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (@ScreenID IS NULL OR s.ScreenID=@ScreenID)
 AND (@RoleName IN ('Admin','Project Manager') OR EXISTS(SELECT 1 FROM MobileCode_ScreenDeveloper sd WHERE sd.ScreenID=s.ScreenID AND sd.UserID=@UserID)) ORDER BY s.ScreenName;
 SELECT h.HistoryID,h.Scope,h.ScreenID,h.FromStatus,h.ToStatus,h.Remarks,h.ChangedBy,h.ChangedOn
 FROM MobileCode_DevelopmentStatusHistory h WHERE h.ProjectID=@ProjectID AND (@ScreenID IS NULL OR h.ScreenID=@ScreenID)
 AND (@RoleName IN ('Admin','Project Manager') OR (h.ScreenID IS NOT NULL AND EXISTS(SELECT 1 FROM MobileCode_ScreenDeveloper sd WHERE sd.ScreenID=h.ScreenID AND sd.UserID=@UserID))) ORDER BY h.HistoryID DESC;
 SELECT Scope,StatusCode,StatusDescription,DisplayOrder FROM MobileCode_DevelopmentStatusMaster ORDER BY Scope,DisplayOrder;
 SELECT t.TestID,t.ScreenID,t.Result,t.Remarks,t.TestedBy,t.TestedOn
 FROM MobileCode_FunctionalTestResult t
 WHERE t.ProjectID=@ProjectID AND (@ScreenID IS NULL OR t.ScreenID=@ScreenID)
 AND (@RoleName IN ('Admin','Project Manager') OR EXISTS
   (SELECT 1 FROM MobileCode_ScreenDeveloper sd WHERE sd.ScreenID=t.ScreenID AND sd.UserID=@UserID))
 ORDER BY t.TestID DESC;

END;
GO
CREATE OR ALTER PROCEDURE MobileCode_DevelopmentStatus_Update_sp
 @ProjectID INT,@ScreenID INT=NULL,@StatusCode NVARCHAR(35),@ExpectedRevision INT,
 @Remarks NVARCHAR(1000),@UserID INT,@RoleName NVARCHAR(50)
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 DECLARE @Scope NVARCHAR(12)=CASE WHEN @ScreenID IS NULL THEN 'PROJECT' ELSE 'SCREEN' END,
 @Old NVARCHAR(35),@Rev INT,@OldOrder INT,@NewOrder INT,@Msg NVARCHAR(400),@OldName NVARCHAR(100),@NewName NVARCHAR(100);
 IF NULLIF(LTRIM(RTRIM(@Remarks)),'') IS NULL THROW 51010,'Enter remarks for the status change.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_DevelopmentStatusMaster WHERE Scope=@Scope AND StatusCode=@StatusCode) THROW 51011,'The selected status is not valid here. Reload the page and choose a status from the list.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID AND IsDeleted=0) THROW 51012,'The project was not found or has been deleted.',1;
 IF @Scope='PROJECT' AND @RoleName<>'Project Manager' THROW 51013,'Only the Project Manager can change the project status.',1;
 IF @Scope='PROJECT' AND NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID) THROW 51014,'You are not assigned to this project as Project Manager.',1;
 IF @Scope='SCREEN' BEGIN
  IF @RoleName NOT IN ('Developer','Project Manager') THROW 51015,'Your role cannot change the screen status. Developers and Project Managers can.',1;
  IF NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ScreenID=@ScreenID AND ProjectID=@ProjectID AND IsDeleted=0) THROW 51016,'The screen was not found in this project. Reload the page.',1;
  IF @RoleName='Developer' AND NOT EXISTS(SELECT 1 FROM MobileCode_ScreenDeveloper WHERE ScreenID=@ScreenID AND UserID=@UserID) THROW 51017,'You are not assigned to this screen as developer. Ask the Project Manager to assign you.',1;
  IF @RoleName='Project Manager' AND NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID) THROW 51018,'You are not assigned to this project as Project Manager.',1;
  IF @RoleName='Developer' AND @StatusCode='SCREEN_COMPLETED' THROW 51019,'Only the Project Manager can mark a screen as completed. Ask the Project Manager to approve it.',1;
 END;
 BEGIN TRAN;
 IF @Scope='SCREEN' BEGIN
  IF NOT EXISTS(SELECT 1 FROM MobileCode_ScreenDevelopmentStatus WHERE ScreenID=@ScreenID)
   INSERT MobileCode_ScreenDevelopmentStatus(ScreenID) VALUES(@ScreenID);
  SELECT @Old=StatusCode,@Rev=Revision FROM MobileCode_ScreenDevelopmentStatus WITH(UPDLOCK,HOLDLOCK) WHERE ScreenID=@ScreenID;
 END ELSE BEGIN
  IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID)
   INSERT MobileCode_ProjectDevelopmentStatus(ProjectID) VALUES(@ProjectID);
  SELECT @Old=StatusCode,@Rev=Revision FROM MobileCode_ProjectDevelopmentStatus WITH(UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID;
 END;
 IF @Rev<>@ExpectedRevision BEGIN ROLLBACK; THROW 51020,'The status was changed by another user. Reload the page and try again.',1; END;
 SELECT @OldOrder=DisplayOrder FROM MobileCode_DevelopmentStatusMaster WHERE Scope=@Scope AND StatusCode=@Old;
 SELECT @NewOrder=DisplayOrder FROM MobileCode_DevelopmentStatusMaster WHERE Scope=@Scope AND StatusCode=@StatusCode;
 IF @NewOrder>@OldOrder+1 OR @NewOrder<@OldOrder-1 BEGIN
  ROLLBACK;
  SELECT @OldName=StatusDescription FROM MobileCode_DevelopmentStatusMaster WHERE Scope=@Scope AND StatusCode=@Old;
  SELECT @NewName=StatusDescription FROM MobileCode_DevelopmentStatusMaster WHERE Scope=@Scope AND StatusCode=@StatusCode;
  SET @Msg=CONCAT(N'The status moves one step at a time. Current status: ',COALESCE(@OldName,@Old,N'not set'),N'; selected: ',COALESCE(@NewName,@StatusCode),N'. Choose the next or previous step.');
  THROW 51021,@Msg,1;
 END;
 IF @Scope='PROJECT' AND @StatusCode IN ('DEVELOPMENT_COMPLETED','FUNCTIONAL_TESTING','APPLICATION_COMPLETED') BEGIN
  IF EXISTS(SELECT 1 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (ss.StatusCode IS NULL OR
    (@StatusCode='DEVELOPMENT_COMPLETED' AND ss.StatusCode NOT IN ('DEVELOPMENT_COMPLETED','FUNCTIONAL_TESTING','SCREEN_COMPLETED')) OR
    (@StatusCode='FUNCTIONAL_TESTING' AND ss.StatusCode NOT IN ('FUNCTIONAL_TESTING','SCREEN_COMPLETED')) OR
    (@StatusCode='APPLICATION_COMPLETED' AND ss.StatusCode<>'SCREEN_COMPLETED'))) BEGIN ROLLBACK; THROW 51022,'Some screens have not reached the required status yet. Move every screen forward first (see the screen list).',1; END;
  IF @StatusCode='APPLICATION_COMPLETED' AND (NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0)
    OR EXISTS(SELECT 1 FROM MobileCode_Screen s WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND NOT EXISTS(
      SELECT 1 FROM MobileCode_FunctionalTestResult t WHERE t.ScreenID=s.ScreenID AND t.Result='PASS' AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=s.ScreenID)))) BEGIN ROLLBACK; THROW 51023,'Every screen needs a passed functional test (its latest result must be PASS) before the application can be completed.',1; END;
 END;
 IF @Scope='SCREEN' BEGIN
  IF @StatusCode='SCREEN_COMPLETED' AND NOT EXISTS(SELECT 1 FROM MobileCode_FunctionalTestResult t WHERE t.ScreenID=@ScreenID AND t.Result='PASS' AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=@ScreenID)) BEGIN ROLLBACK; THROW 51024,'Record a passed functional test for this screen before marking it completed.',1; END;
  UPDATE MobileCode_ScreenDevelopmentStatus SET StatusCode=@StatusCode,Revision=Revision+1,UpdatedBy=@UserID,UpdatedOn=SYSUTCDATETIME() WHERE ScreenID=@ScreenID;
 END ELSE UPDATE MobileCode_ProjectDevelopmentStatus SET StatusCode=@StatusCode,Revision=Revision+1,UpdatedBy=@UserID,UpdatedOn=SYSUTCDATETIME() WHERE ProjectID=@ProjectID;
 INSERT MobileCode_DevelopmentStatusHistory(Scope,ProjectID,ScreenID,FromStatus,ToStatus,Remarks,ChangedBy)
 VALUES(@Scope,@ProjectID,@ScreenID,@Old,@StatusCode,@Remarks,@UserID);
 COMMIT;
 SELECT @Scope AS Scope,@StatusCode AS StatusCode,@Rev+1 AS Revision;
END;
GO
/* Complete application in one step (Project Manager of the project): in one transaction every screen becomes
   Screen Completed, screens without a functional test get a PASS with the PM's remarks, and the application becomes
   Application Completed. Every change is written to the status history. Refused when a screen's latest functional
   test is FAIL (the PM records a PASS for it first), so a recorded failure is never passed over silently. */
CREATE OR ALTER PROCEDURE MobileCode_Project_CompleteApplication_sp
 @ProjectID INT,@ExpectedRevision INT,@Remarks NVARCHAR(1000),@UserID INT,@RoleName NVARCHAR(50)
AS BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 DECLARE @Old NVARCHAR(35),@Rev INT,@Failed NVARCHAR(1800),@Msg NVARCHAR(2048),@Note NVARCHAR(1000),
  @ScreensCompleted INT,@TestsRecorded INT;
 IF NULLIF(LTRIM(RTRIM(@Remarks)),'') IS NULL THROW 51010,'Enter remarks for the status change.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Project WHERE ProjectID=@ProjectID AND IsDeleted=0) THROW 51012,'The project was not found or has been deleted.',1;
 IF @RoleName<>'Project Manager' THROW 51013,'Only the Project Manager can change the project status.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID) THROW 51014,'You are not assigned to this project as Project Manager.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0) THROW 51025,'The application has no screens yet, so it cannot be completed.',1;
 SET @Note=LEFT(CONCAT(N'Application completed: ',LTRIM(RTRIM(@Remarks))),1000);
 BEGIN TRAN;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID)
  INSERT MobileCode_ProjectDevelopmentStatus(ProjectID) VALUES(@ProjectID);
 SELECT @Old=StatusCode,@Rev=Revision FROM MobileCode_ProjectDevelopmentStatus WITH(UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID;
 IF @Rev<>@ExpectedRevision BEGIN ROLLBACK; THROW 51020,'The status was changed by another user. Reload the page and try again.',1; END;
 IF @Old='APPLICATION_COMPLETED' BEGIN ROLLBACK; THROW 51026,'The application is already completed.',1; END;
 -- Screens of the project with their current status and latest functional test (locked until the end).
 DECLARE @Screens TABLE(ScreenID INT PRIMARY KEY,ScreenName NVARCHAR(150) NOT NULL,OldStatus NVARCHAR(35) NULL,LatestResult NVARCHAR(10) NULL);
 INSERT @Screens(ScreenID,ScreenName,OldStatus,LatestResult)
 SELECT s.ScreenID,s.ScreenName,ss.StatusCode,
  (SELECT TOP (1) t.Result FROM MobileCode_FunctionalTestResult t WHERE t.ScreenID=s.ScreenID ORDER BY t.TestID DESC)
 FROM MobileCode_Screen s WITH(UPDLOCK,HOLDLOCK)
 LEFT JOIN MobileCode_ScreenDevelopmentStatus ss WITH(UPDLOCK,HOLDLOCK) ON ss.ScreenID=s.ScreenID
 WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0;
 SELECT @Failed=STUFF((SELECT N', '+ScreenName FROM @Screens WHERE LatestResult='FAIL' ORDER BY ScreenName FOR XML PATH(''),TYPE).value('.','NVARCHAR(1800)'),1,2,N'');
 IF @Failed IS NOT NULL BEGIN
  ROLLBACK;
  SET @Msg=CONCAT(N'These screens failed their last functional test: ',@Failed,N'. Record a PASS for them first, then complete the application.');
  THROW 51027,@Msg,1;
 END;
 INSERT MobileCode_FunctionalTestResult(ProjectID,ScreenID,Result,Remarks,TestedBy)
 SELECT @ProjectID,ScreenID,'PASS',@Note,@UserID FROM @Screens WHERE LatestResult IS NULL;
 SET @TestsRecorded=@@ROWCOUNT;
 INSERT MobileCode_ScreenDevelopmentStatus(ScreenID) SELECT ScreenID FROM @Screens WHERE OldStatus IS NULL;
 INSERT MobileCode_DevelopmentStatusHistory(Scope,ProjectID,ScreenID,FromStatus,ToStatus,Remarks,ChangedBy)
 SELECT 'SCREEN',@ProjectID,ScreenID,COALESCE(OldStatus,'ANALYSIS'),'SCREEN_COMPLETED',@Note,@UserID
 FROM @Screens WHERE COALESCE(OldStatus,'')<>'SCREEN_COMPLETED';
 SET @ScreensCompleted=@@ROWCOUNT;
 UPDATE ss SET StatusCode='SCREEN_COMPLETED',Revision=ss.Revision+1,UpdatedBy=@UserID,UpdatedOn=SYSUTCDATETIME()
 FROM MobileCode_ScreenDevelopmentStatus ss JOIN @Screens x ON x.ScreenID=ss.ScreenID WHERE ss.StatusCode<>'SCREEN_COMPLETED';
 UPDATE MobileCode_ProjectDevelopmentStatus SET StatusCode='APPLICATION_COMPLETED',Revision=Revision+1,UpdatedBy=@UserID,UpdatedOn=SYSUTCDATETIME() WHERE ProjectID=@ProjectID;
 INSERT MobileCode_DevelopmentStatusHistory(Scope,ProjectID,ScreenID,FromStatus,ToStatus,Remarks,ChangedBy)
 VALUES('PROJECT',@ProjectID,NULL,@Old,'APPLICATION_COMPLETED',@Note,@UserID);
 COMMIT;
 SELECT 'PROJECT' AS Scope,'APPLICATION_COMPLETED' AS StatusCode,@Rev+1 AS Revision,
  @ScreensCompleted AS ScreensCompleted,@TestsRecorded AS TestsRecorded;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_FunctionalTest_Save_sp
 @ProjectID INT,@ScreenID INT,@Result NVARCHAR(10),@Remarks NVARCHAR(1000),@UserID INT,@RoleName NVARCHAR(50)
AS BEGIN
 SET NOCOUNT ON;
 SET XACT_ABORT ON;
 IF @RoleName<>'Project Manager' OR NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID)
  THROW 51030,'Only the Project Manager assigned to this project can record functional tests.',1;
 IF @Result NOT IN ('PASS','FAIL') OR NULLIF(LTRIM(RTRIM(@Remarks)),'') IS NULL
  THROW 51031,'Choose PASS or FAIL and enter remarks.',1;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND ScreenID=@ScreenID AND IsDeleted=0)
  THROW 51032,'The screen was not found in this project. Reload the page.',1;
 BEGIN TRAN;
 INSERT MobileCode_FunctionalTestResult(ProjectID,ScreenID,Result,Remarks,TestedBy)
 VALUES(@ProjectID,@ScreenID,@Result,@Remarks,@UserID);
 DECLARE @TestID BIGINT=CAST(SCOPE_IDENTITY() AS BIGINT);
 IF @Result='FAIL'
 BEGIN
  DECLARE @OldStatus NVARCHAR(35),@Revision INT;
  SELECT @OldStatus=StatusCode,@Revision=Revision FROM MobileCode_ScreenDevelopmentStatus WITH(UPDLOCK,HOLDLOCK) WHERE ScreenID=@ScreenID;
  IF @OldStatus IS NOT NULL AND @OldStatus<>N'DEVELOPMENT_STARTED'
  BEGIN
   UPDATE MobileCode_ScreenDevelopmentStatus SET StatusCode=N'DEVELOPMENT_STARTED',Revision=Revision+1,UpdatedBy=@UserID,UpdatedOn=SYSUTCDATETIME() WHERE ScreenID=@ScreenID;
   INSERT MobileCode_DevelopmentStatusHistory(Scope,ProjectID,ScreenID,FromStatus,ToStatus,Remarks,ChangedBy)
   VALUES(N'SCREEN',@ProjectID,@ScreenID,@OldStatus,N'DEVELOPMENT_STARTED',CONCAT(N'Functional test failed: ',@Remarks),@UserID);
  END;
  DECLARE @ProjectOld NVARCHAR(35);
  SELECT @ProjectOld=StatusCode FROM MobileCode_ProjectDevelopmentStatus WITH(UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID;
  IF @ProjectOld IN (N'APPLICATION_COMPLETED',N'DEVELOPMENT_COMPLETED')
  BEGIN
   UPDATE MobileCode_ProjectDevelopmentStatus SET StatusCode=N'DEVELOPMENT_STARTED',Revision=Revision+1,UpdatedBy=@UserID,UpdatedOn=SYSUTCDATETIME() WHERE ProjectID=@ProjectID;
   INSERT MobileCode_DevelopmentStatusHistory(Scope,ProjectID,ScreenID,FromStatus,ToStatus,Remarks,ChangedBy)
   VALUES(N'PROJECT',@ProjectID,NULL,@ProjectOld,N'DEVELOPMENT_STARTED',N'Reopened after screen functional test failure',@UserID);
  END;
 END;
 COMMIT;
 SELECT @TestID AS TestID, @Result AS Result, CAST(CASE WHEN @Result='FAIL' THEN 1 ELSE 0 END AS BIT) AS Reopened;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_Project_BuildEligibility_sp @ProjectID INT,@UserID INT,@RoleName NVARCHAR(50)
AS BEGIN SET NOCOUNT ON;
 IF @RoleName NOT IN ('Admin','Project Manager') THROW 51040,'Role not allowed',1;
 IF @RoleName='Project Manager' AND NOT EXISTS(SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID=@ProjectID AND UserID=@UserID) THROW 51041,'Project access denied',1;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID AND StatusCode='APPLICATION_COMPLETED')
 AND EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0)
 AND NOT EXISTS(SELECT 1 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (ss.StatusCode IS NULL OR ss.StatusCode<>'SCREEN_COMPLETED'))
 AND NOT EXISTS(SELECT 1 FROM MobileCode_Screen s WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND NOT EXISTS(SELECT 1 FROM MobileCode_FunctionalTestResult t WHERE t.ScreenID=s.ScreenID AND t.Result='PASS' AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=s.ScreenID)))
 THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS Eligible;
END;
GO

GO


-- Database-managed test allowlist
-- Studio DB only. The backend reads the allowlist; no environment variable is used.
CREATE OR ALTER PROCEDURE MobileCode_AllowedTestDatabase_Check_sp
 @DatabaseName NVARCHAR(128)
AS
BEGIN
 SET NOCOUNT ON;
 SELECT CAST(CASE WHEN EXISTS (
  SELECT 1 FROM MobileCode_AllowedTestDatabase
  WHERE DatabaseName = @DatabaseName AND IsEnabled = 1
 ) THEN 1 ELSE 0 END AS BIT) AS IsAllowed;
END;
GO

-- REST API endpoint catalog: Studio metadata only, no HTTP execution.
CREATE OR ALTER PROCEDURE MobileCode_ProjectApiEndpoint_List_sp
 @ProjectID INT
AS
BEGIN
 SET NOCOUNT ON;
 SELECT EndpointID,ProjectID,EndpointName,BaseUrl,HttpMethod,RelativePath,TimeoutSeconds,IsActive,CreatedOn
 FROM MobileCode_ProjectApiEndpoint WHERE ProjectID=@ProjectID ORDER BY EndpointName;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectApiEndpoint_Save_sp
 @ProjectID INT,@EndpointName NVARCHAR(100),@BaseUrl NVARCHAR(500),
 @HttpMethod VARCHAR(6),@RelativePath NVARCHAR(500),@TimeoutSeconds INT,@ChangedBy INT
AS
BEGIN
 SET NOCOUNT ON;
 IF @HttpMethod NOT IN ('GET','POST','PUT','PATCH','DELETE') OR @TimeoutSeconds NOT BETWEEN 1 AND 60
  THROW 51001,'Invalid API endpoint configuration.',1;
 UPDATE MobileCode_ProjectApiEndpoint
 SET BaseUrl=@BaseUrl,HttpMethod=@HttpMethod,RelativePath=@RelativePath,TimeoutSeconds=@TimeoutSeconds,IsActive=1
 WHERE ProjectID=@ProjectID AND EndpointName=@EndpointName;
 IF @@ROWCOUNT=0
  INSERT MobileCode_ProjectApiEndpoint(ProjectID,EndpointName,BaseUrl,HttpMethod,RelativePath,TimeoutSeconds,CreatedBy)
  VALUES(@ProjectID,@EndpointName,@BaseUrl,@HttpMethod,@RelativePath,@TimeoutSeconds,@ChangedBy);
 SELECT EndpointID,EndpointName FROM MobileCode_ProjectApiEndpoint WHERE ProjectID=@ProjectID AND EndpointName=@EndpointName;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectApiEndpoint_Remove_sp
 @ProjectID INT,@EndpointID INT
AS
BEGIN
 SET NOCOUNT ON;
 UPDATE MobileCode_ProjectApiEndpoint SET IsActive=0 WHERE ProjectID=@ProjectID AND EndpointID=@EndpointID;
END;
GO


CREATE OR ALTER PROCEDURE MobileCode_ProjectApiCredential_Save_sp
 @ProjectID INT,@EndpointID INT,@AuthType VARCHAR(12),@HeaderName VARCHAR(64)=NULL,
 @UsernameEncrypted NVARCHAR(MAX)=NULL,@SecretEncrypted NVARCHAR(MAX),@UpdatedBy INT
AS
BEGIN
 SET NOCOUNT ON;
 IF NOT EXISTS (SELECT 1 FROM MobileCode_ProjectApiEndpoint WHERE EndpointID=@EndpointID AND ProjectID=@ProjectID AND IsActive=1)
  THROW 51010,'Endpoint not approved for project.',1;
 IF @AuthType NOT IN ('Bearer','ApiKey','Basic') OR NULLIF(@SecretEncrypted,N'') IS NULL
  THROW 51011,'Invalid API credential configuration.',1;
 IF @AuthType='ApiKey' AND (@HeaderName IS NULL OR @HeaderName NOT LIKE '[A-Za-z]%')
  THROW 51012,'API key header name required.',1;
 UPDATE MobileCode_ProjectApiCredential SET AuthType=@AuthType,HeaderName=@HeaderName,
  UsernameEncrypted=@UsernameEncrypted,SecretEncrypted=@SecretEncrypted,UpdatedBy=@UpdatedBy,UpdatedOn=SYSUTCDATETIME()
 WHERE EndpointID=@EndpointID;
 IF @@ROWCOUNT=0 INSERT MobileCode_ProjectApiCredential
 (EndpointID,AuthType,HeaderName,UsernameEncrypted,SecretEncrypted,UpdatedBy)
 VALUES(@EndpointID,@AuthType,@HeaderName,@UsernameEncrypted,@SecretEncrypted,@UpdatedBy);
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectApiCredential_Get_sp
 @ProjectID INT,@EndpointID INT
AS
BEGIN
 SET NOCOUNT ON;
 SELECT c.AuthType,c.HeaderName,c.UsernameEncrypted,c.SecretEncrypted
 FROM MobileCode_ProjectApiCredential c
 INNER JOIN MobileCode_ProjectApiEndpoint e ON e.EndpointID=c.EndpointID
 WHERE e.ProjectID=@ProjectID AND e.EndpointID=@EndpointID AND e.IsActive=1;
END;
GO
CREATE OR ALTER PROCEDURE MobileCode_ProjectApiCredential_Remove_sp
 @ProjectID INT,@EndpointID INT
AS
BEGIN
 SET NOCOUNT ON;
 DELETE c FROM MobileCode_ProjectApiCredential c
 INNER JOIN MobileCode_ProjectApiEndpoint e ON e.EndpointID=c.EndpointID
 WHERE e.ProjectID=@ProjectID AND e.EndpointID=@EndpointID;
END;
GO

/* =====================================================================
   Initial Admin login (first sign-in after a fresh install, or after 99_MobileCode_Base_DeleteStudio.sql)
     User name : admin
     Password  : Admin@123        (bcrypt hash below, checked by the Studio backend)
   Creates the user only when it does not exist, so re-running this script is safe and never
   changes an existing password. To reset a forgotten admin password to Admin@123, set
   @ResetPassword = 1 and run this block again.
   After the first sign-in: Admin > Users, create your own Admin user, then deactivate this one.
   ===================================================================== */
DECLARE @AdminUserName NVARCHAR(100) = N'admin';
DECLARE @AdminHash     NVARCHAR(255) = N'$2a$10$fcyVpAdGE5fuD4oP95dnkOnpSG6kTb.Od/rw1/TI3T/fVGnshwrs2';  -- Admin@123
DECLARE @ResetPassword BIT           = 0;

IF NOT EXISTS (SELECT 1 FROM MobileCode_User WHERE UserName = @AdminUserName)
BEGIN
    EXEC MobileCode_User_Createsp
         @UserName = @AdminUserName, @DisplayName = N'Administrator', @PasswordHash = @AdminHash,
         @RoleName = N'Admin', @CreatedBy = N'setup';
    PRINT N'Admin user "admin" created. Sign in with admin / Admin@123.';
END
ELSE IF @ResetPassword = 1
BEGIN
    UPDATE MobileCode_User
    SET PasswordHash = @AdminHash, RoleName = N'Admin', IsActive = 1, UpdatedBy = N'setup', UpdatedDate = SYSUTCDATETIME()
    WHERE UserName = @AdminUserName;
    PRINT N'Admin password reset to Admin@123.';
END
ELSE
    PRINT N'Admin user "admin" already exists; password not changed.';
GO

-- Environment profiles are metadata only. SQL/API credentials remain in existing protected registries.
CREATE OR ALTER PROCEDURE dbo.MobileCode_AppEnvironment_List_sp @ProjectID INT AS
BEGIN SET NOCOUNT ON;
 SELECT EnvironmentID,ProjectID,EnvironmentCode,DisplayName,IsActive,UpdatedOn
 FROM dbo.MobileCode_AppEnvironment WHERE ProjectID=@ProjectID ORDER BY CASE EnvironmentCode WHEN 'Development' THEN 1 WHEN 'Simulation' THEN 2 ELSE 3 END;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_AppEnvironment_Save_sp
 @ProjectID INT,@EnvironmentCode VARCHAR(12),@DisplayName NVARCHAR(100),@IsActive BIT,@UpdatedBy INT AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF @EnvironmentCode NOT IN ('Development','Simulation','Live') THROW 51001,'Invalid environment',1;
 BEGIN TRAN;
 UPDATE dbo.MobileCode_AppEnvironment WITH(UPDLOCK,SERIALIZABLE) SET DisplayName=@DisplayName,IsActive=@IsActive,UpdatedBy=@UpdatedBy,UpdatedOn=SYSUTCDATETIME()
 WHERE ProjectID=@ProjectID AND EnvironmentCode=@EnvironmentCode;
 IF @@ROWCOUNT=0 INSERT dbo.MobileCode_AppEnvironment(ProjectID,EnvironmentCode,DisplayName,IsActive,UpdatedBy)
 VALUES(@ProjectID,@EnvironmentCode,@DisplayName,@IsActive,@UpdatedBy);
 COMMIT;
END
GO
-- Effective logging mode is resolved at request time; an expired override automatically reverts.
CREATE OR ALTER PROCEDURE dbo.MobileCode_Mon_LogPolicy_Get_sp
 @ProjectID INT, @EnvironmentCode VARCHAR(12) AS
BEGIN SET NOCOUNT ON;
 IF @EnvironmentCode NOT IN ('Development','Simulation','Live') THROW 51010,'Invalid environment',1;
 SELECT COALESCE(CASE WHEN ExpiresOn IS NOT NULL AND ExpiresOn<=SYSUTCDATETIME()
                     THEN PreviousMode ELSE LogMode END,'Production') AS LogMode,
        ExpiresOn, UpdatedOn
 FROM dbo.MobileCode_MonLogPolicy WHERE ProjectID=@ProjectID AND EnvironmentCode=@EnvironmentCode;
 IF @@ROWCOUNT=0 SELECT CAST('Production' AS VARCHAR(12)) AS LogMode,
     CAST(NULL AS DATETIME2(3)) AS ExpiresOn,CAST(NULL AS DATETIME2(3)) AS UpdatedOn;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_Mon_LogPolicy_Save_sp
 @ProjectID INT,@EnvironmentCode VARCHAR(12),@LogMode VARCHAR(12),
 @ExpiresOn DATETIME2(3)=NULL,@ChangeReason NVARCHAR(500)=NULL,@UpdatedBy INT AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF @EnvironmentCode NOT IN ('Development','Simulation','Live') THROW 51011,'Invalid environment',1;
 IF @LogMode NOT IN ('Deep','Standard','Production') THROW 51012,'Invalid logging mode',1;
 IF @ExpiresOn IS NOT NULL AND @ExpiresOn<=SYSUTCDATETIME() THROW 51013,'Expiry must be in future',1;
 IF @ExpiresOn IS NOT NULL AND NULLIF(LTRIM(RTRIM(@ChangeReason)),'') IS NULL THROW 51014,'Reason required for temporary override',1;
 DECLARE @OldMode VARCHAR(12),@EffectiveMode VARCHAR(12);
 BEGIN TRAN;
 SELECT @OldMode=LogMode,@EffectiveMode=CASE WHEN ExpiresOn IS NOT NULL AND ExpiresOn<=SYSUTCDATETIME() THEN PreviousMode ELSE LogMode END
 FROM dbo.MobileCode_MonLogPolicy WITH(UPDLOCK,HOLDLOCK) WHERE ProjectID=@ProjectID AND EnvironmentCode=@EnvironmentCode;
 SET @EffectiveMode=COALESCE(@EffectiveMode,'Production');
 UPDATE dbo.MobileCode_MonLogPolicy
 SET LogMode=@LogMode, PreviousMode=CASE WHEN @ExpiresOn IS NULL THEN NULL ELSE @EffectiveMode END,
     ExpiresOn=@ExpiresOn,ChangeReason=@ChangeReason,UpdatedBy=@UpdatedBy,UpdatedOn=SYSUTCDATETIME()
 WHERE ProjectID=@ProjectID AND EnvironmentCode=@EnvironmentCode;
 IF @@ROWCOUNT=0 INSERT dbo.MobileCode_MonLogPolicy
 (ProjectID,EnvironmentCode,LogMode,PreviousMode,ExpiresOn,ChangeReason,UpdatedBy)
 VALUES(@ProjectID,@EnvironmentCode,@LogMode,CASE WHEN @ExpiresOn IS NULL THEN NULL ELSE @EffectiveMode END,@ExpiresOn,@ChangeReason,@UpdatedBy);
 INSERT dbo.MobileCode_MonLogPolicyAudit(ProjectID,EnvironmentCode,OldMode,NewMode,ExpiresOn,ChangeReason,ChangedBy)
 VALUES(@ProjectID,@EnvironmentCode,@EffectiveMode,@LogMode,@ExpiresOn,@ChangeReason,@UpdatedBy);
 COMMIT;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_Mon_Event_Batch_sp
 @ProjectID INT,@EnvironmentCode VARCHAR(12),@SourceType VARCHAR(12),@EventsJson NVARCHAR(MAX) AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF @EnvironmentCode NOT IN ('Development','Simulation','Live') OR @SourceType NOT IN ('Studio','App','Gateway') THROW 51002,'Invalid telemetry context',1;
 IF ISJSON(@EventsJson)<>1 THROW 51003,'Invalid telemetry JSON',1;
 IF (SELECT COUNT_BIG(*) FROM OPENJSON(@EventsJson))>100 THROW 51004,'Batch exceeds 100 events',1;
 ;WITH Parsed AS (
 SELECT * FROM OPENJSON(@EventsJson) WITH(
 EventID CHAR(36) '$.eventId', EventType NVARCHAR(60) '$.eventType',Severity VARCHAR(12) '$.severity',
 SessionID NVARCHAR(80) '$.sessionId',TraceID NVARCHAR(80) '$.traceId',ScreenID INT '$.screenId',ActionID NVARCHAR(80) '$.actionId',
 UserID INT '$.userId',BuildID NVARCHAR(80) '$.buildId',AppVersion NVARCHAR(40) '$.appVersion',
 DurationMs INT '$.durationMs',HttpStatus SMALLINT '$.httpStatus',ErrorCode NVARCHAR(80) '$.errorCode',
 ResourceType NVARCHAR(30) '$.resourceType',ResourceValue FLOAT '$.resourceValue',ResourceUnit NVARCHAR(20) '$.resourceUnit',
 OccurredOn DATETIME2(3) '$.occurredOn'))
 INSERT dbo.MobileCode_MonEvent(EventID,ProjectID,EnvironmentCode,SourceType,EventType,Severity,SessionID,TraceID,ScreenID,ActionID,UserID,BuildID,AppVersion,DurationMs,HttpStatus,ErrorCode,ResourceType,ResourceValue,ResourceUnit,OccurredOn)
 SELECT UPPER(p.EventID),@ProjectID,@EnvironmentCode,@SourceType,p.EventType,p.Severity,p.SessionID,p.TraceID,p.ScreenID,p.ActionID,p.UserID,p.BuildID,p.AppVersion,p.DurationMs,p.HttpStatus,p.ErrorCode,p.ResourceType,p.ResourceValue,p.ResourceUnit,p.OccurredOn
 FROM Parsed p WHERE p.EventID LIKE '________-____-____-____-____________' AND p.EventID NOT LIKE '%[^0-9A-Fa-f-]%' AND p.EventType IS NOT NULL AND p.Severity IN ('Info','Warning','Error','Critical')
 AND p.OccurredOn IS NOT NULL AND NOT EXISTS(SELECT 1 FROM dbo.MobileCode_MonEvent t WITH(UPDLOCK,HOLDLOCK) WHERE t.EventID=UPPER(p.EventID));
 SELECT @@ROWCOUNT AS Inserted;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_Mon_Event_List_sp
 @ProjectID INT,@EnvironmentCode VARCHAR(12)=NULL,@Limit INT=100,@TraceID NVARCHAR(80)=NULL AS
BEGIN SET NOCOUNT ON;
 SET @Limit=CASE WHEN @Limit BETWEEN 1 AND 500 THEN @Limit ELSE 100 END;
 SELECT TOP (@Limit) EventID,ProjectID,EnvironmentCode,SourceType,EventType,Severity,SessionID,TraceID,ScreenID,ActionID,UserID,BuildID,AppVersion,DurationMs,HttpStatus,ErrorCode,ResourceType,ResourceValue,ResourceUnit,OccurredOn,ReceivedOn
 FROM dbo.MobileCode_MonEvent WHERE ProjectID=@ProjectID AND (@EnvironmentCode IS NULL OR EnvironmentCode=@EnvironmentCode)
 AND (@TraceID IS NULL OR TraceID=@TraceID) ORDER BY OccurredOn DESC;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_Mon_Event_Summary_sp @ProjectID INT,@EnvironmentCode VARCHAR(12)=NULL AS
BEGIN SET NOCOUNT ON;
 SELECT EnvironmentCode,COUNT_BIG(*) AS EventCount,
 SUM(CASE WHEN Severity IN ('Error','Critical') THEN CONVERT(BIGINT,1) ELSE CONVERT(BIGINT,0) END) AS ErrorCount,
 AVG(CASE WHEN DurationMs IS NOT NULL THEN CONVERT(FLOAT,DurationMs) END) AS AvgDurationMs,
 MAX(DurationMs) AS MaxDurationMs
 FROM dbo.MobileCode_MonEvent WHERE ProjectID=@ProjectID AND (@EnvironmentCode IS NULL OR EnvironmentCode=@EnvironmentCode)
 AND OccurredOn>=DATEADD(DAY,-1,SYSUTCDATETIME()) GROUP BY EnvironmentCode;
END
GO


GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResourceSettings_Get_sp @ProjectID INT AS
BEGIN SET NOCOUNT ON;
 SELECT ResourcePath FROM dbo.MobileCode_ProjectResourceSettings WHERE ProjectID=@ProjectID;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResourceSettings_Save_sp
 @ProjectID INT,@ResourcePath NVARCHAR(180),@UpdatedBy NVARCHAR(100) AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID=@ProjectID) THROW 51001,'Project not found',1;
 UPDATE dbo.MobileCode_ProjectResourceSettings SET ResourcePath=@ResourcePath,UpdatedBy=@UpdatedBy,UpdatedAt=SYSUTCDATETIME() WHERE ProjectID=@ProjectID;
 IF @@ROWCOUNT=0 INSERT dbo.MobileCode_ProjectResourceSettings(ProjectID,ResourcePath,UpdatedBy) VALUES(@ProjectID,@ResourcePath,@UpdatedBy);
 SELECT ResourcePath FROM dbo.MobileCode_ProjectResourceSettings WHERE ProjectID=@ProjectID;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResource_List_sp @ProjectID INT AS
BEGIN SET NOCOUNT ON;
 SELECT ResourceID,ResourceName,ResourceKey,Category,FileName,ContentType,FileSize,Width,Height,CreatedAt,CreatedBy,UpdatedAt,UpdatedBy
 FROM dbo.MobileCode_ProjectResource WHERE ProjectID=@ProjectID AND IsActive=1 ORDER BY Category,ResourceName;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResource_Get_sp @ProjectID INT,@ResourceID INT AS
BEGIN SET NOCOUNT ON;
 SELECT ResourceID,ResourceName,ResourceKey,Category,FileName,ContentType,FileSize,Width,Height
 FROM dbo.MobileCode_ProjectResource WHERE ProjectID=@ProjectID AND ResourceID=@ResourceID AND IsActive=1;
END
GO
/* Add an asset (already converted to WebP by the server). The key must be unused among the project's active assets. */
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResource_Add_sp
 @ProjectID INT,@ResourceName NVARCHAR(120),@Category NVARCHAR(30),@FileName NVARCHAR(120),@ContentType NVARCHAR(40),@FileSize BIGINT,@CreatedBy NVARCHAR(100),
 @ResourceKey NVARCHAR(60)=NULL,@Width INT=NULL,@Height INT=NULL AS
BEGIN SET NOCOUNT ON;
 IF @ResourceKey IS NOT NULL AND EXISTS(SELECT 1 FROM dbo.MobileCode_ProjectResource WHERE ProjectID=@ProjectID AND ResourceKey=@ResourceKey AND IsActive=1)
  THROW 50409, N'An asset with this name already exists. Use another name, or Replace the existing one.', 1;
 INSERT dbo.MobileCode_ProjectResource(ProjectID,ResourceName,ResourceKey,Category,FileName,ContentType,FileSize,Width,Height,CreatedBy)
 VALUES(@ProjectID,@ResourceName,@ResourceKey,@Category,@FileName,@ContentType,@FileSize,@Width,@Height,@CreatedBy);
 SELECT CAST(SCOPE_IDENTITY() AS INT) AS ResourceID;
END
GO
/* Replace the picture of an asset (same name and key: screens that use it show the new picture), or give an older
   asset its key and WebP file (conversion). Returns the previous file name so the server can delete it. */
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResource_Replace_sp
 @ProjectID INT,@ResourceID INT,@FileName NVARCHAR(120),@ContentType NVARCHAR(40),@FileSize BIGINT,@Width INT,@Height INT,
 @UpdatedBy NVARCHAR(100),@ResourceKey NVARCHAR(60)=NULL AS
BEGIN SET NOCOUNT ON;
 DECLARE @Old NVARCHAR(120)=(SELECT FileName FROM dbo.MobileCode_ProjectResource WHERE ProjectID=@ProjectID AND ResourceID=@ResourceID AND IsActive=1);
 IF @Old IS NULL THROW 50404, N'Asset not found.', 1;
 IF @ResourceKey IS NOT NULL AND EXISTS(SELECT 1 FROM dbo.MobileCode_ProjectResource WHERE ProjectID=@ProjectID AND ResourceKey=@ResourceKey AND IsActive=1 AND ResourceID<>@ResourceID)
  THROW 50409, N'An asset with this name already exists.', 1;
 UPDATE dbo.MobileCode_ProjectResource
 SET FileName=@FileName,ContentType=@ContentType,FileSize=@FileSize,Width=@Width,Height=@Height,
     ResourceKey=COALESCE(ResourceKey,@ResourceKey),UpdatedAt=SYSUTCDATETIME(),UpdatedBy=@UpdatedBy
 WHERE ProjectID=@ProjectID AND ResourceID=@ResourceID;
 SELECT @Old AS OldFileName;
END
GO
CREATE OR ALTER PROCEDURE dbo.MobileCode_ProjectResource_Remove_sp @ProjectID INT,@ResourceID INT AS
BEGIN SET NOCOUNT ON;
 UPDATE dbo.MobileCode_ProjectResource SET IsActive=0 WHERE ProjectID=@ProjectID AND ResourceID=@ResourceID;
 SELECT @@ROWCOUNT AS Affected;
END
GO

SET XACT_ABORT ON;
GO
-- Run once on existing Studio database. Existing request IDs and approval decisions are preserved.
IF COL_LENGTH('MobileCode_BuildRequest','ApprovalStatus') IS NULL
 ALTER TABLE MobileCode_BuildRequest ADD ApprovalStatus NVARCHAR(20) NULL;
GO
IF COL_LENGTH('MobileCode_BuildRequest','BuildStatus') IS NULL
 ALTER TABLE MobileCode_BuildRequest ADD BuildStatus NVARCHAR(20) NULL;
GO
UPDATE MobileCode_BuildRequest SET ApprovalStatus=CASE WHEN Status IN(N'Pending',N'Rejected') THEN Status ELSE N'Approved' END WHERE ApprovalStatus IS NULL;
UPDATE MobileCode_BuildRequest SET BuildStatus=CASE WHEN Status IN(N'Building',N'Completed',N'Failed') THEN Status ELSE N'NotStarted' END WHERE BuildStatus IS NULL;
GO
ALTER TABLE MobileCode_BuildRequest ALTER COLUMN ApprovalStatus NVARCHAR(20) NOT NULL;
ALTER TABLE MobileCode_BuildRequest ALTER COLUMN BuildStatus NVARCHAR(20) NOT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID(N'MobileCode_BuildRequest') AND parent_column_id=COLUMNPROPERTY(OBJECT_ID(N'MobileCode_BuildRequest'),'ApprovalStatus','ColumnId'))
 ALTER TABLE MobileCode_BuildRequest ADD CONSTRAINT DF_MobileCode_BuildRequest_Approval DEFAULT N'Pending' FOR ApprovalStatus;
IF NOT EXISTS(SELECT 1 FROM sys.default_constraints WHERE parent_object_id=OBJECT_ID(N'MobileCode_BuildRequest') AND parent_column_id=COLUMNPROPERTY(OBJECT_ID(N'MobileCode_BuildRequest'),'BuildStatus','ColumnId'))
 ALTER TABLE MobileCode_BuildRequest ADD CONSTRAINT DF_MobileCode_BuildRequest_Build DEFAULT N'NotStarted' FOR BuildStatus;
GO
IF OBJECT_ID(N'MobileCode_BuildAttempt',N'U') IS NULL
 CREATE TABLE MobileCode_BuildAttempt(AttemptID INT IDENTITY(1,1) PRIMARY KEY,BuildRequestID INT NOT NULL REFERENCES MobileCode_BuildRequest(BuildRequestID),AttemptNumber INT NOT NULL,StartedBy INT NOT NULL REFERENCES MobileCode_User(UserID),StartedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),FinishedDate DATETIME2 NULL,Status NVARCHAR(20) NOT NULL,CONSTRAINT UQ_MobileCode_BuildAttempt_RequestNumber UNIQUE(BuildRequestID,AttemptNumber));
GO
IF COL_LENGTH('MobileCode_BuildAttempt','ErrorMessage') IS NULL ALTER TABLE MobileCode_BuildAttempt ADD ErrorMessage NVARCHAR(2000) NULL;
GO
IF OBJECT_ID(N'MobileCode_BuildLog',N'U') IS NULL
 CREATE TABLE MobileCode_BuildLog(LogID BIGINT IDENTITY(1,1) PRIMARY KEY,AttemptID INT NOT NULL REFERENCES MobileCode_BuildAttempt(AttemptID),LogTime DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),StepCode NVARCHAR(60) NOT NULL,LogLevel NVARCHAR(12) NOT NULL,Message NVARCHAR(2000) NOT NULL);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'MobileCode_BuildLog') AND name=N'IX_MobileCode_BuildLog_Attempt') CREATE INDEX IX_MobileCode_BuildLog_Attempt ON MobileCode_BuildLog(AttemptID,LogID);
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_List_sp @UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 -- A Studio project or an external app version (Increment 95). ProjectName shows the app and version for external apps.
 SELECT b.BuildRequestID,b.ProjectID,COALESCE(p.ProjectName,xa.AppName+N' '+xv.VersionLabel) AS ProjectName,
        CASE WHEN b.ExternalAppVersionID IS NULL THEN N'Studio' ELSE N'External' END AS SourceKind,
        b.ExternalAppVersionID,xv.ExternalAppID,xa.AppName,xv.VersionLabel,b.EasProfile,
        b.RequestedBy,b.Remarks,b.Status,b.ApprovalStatus,b.BuildStatus,b.RequestedDate,b.ReviewedBy,b.ReviewedDate,b.ReviewRemarks,
        (SELECT COUNT(*) FROM MobileCode_BuildAttempt a WHERE a.BuildRequestID=b.BuildRequestID) AS AttemptCount,
        -- Code changes uploaded for the project (built on top of the generated app), as requested.
        b.CodeChangeSetID,cs.FileCount AS CodeChangeFileCount,cs.PackageChangesJson AS CodeChangePackagesJson,cs.UploadedAtUtc AS CodeChangeUploadedAtUtc
 FROM MobileCode_BuildRequest b
 LEFT JOIN MobileCode_Project p ON p.ProjectID=b.ProjectID
 LEFT JOIN dbo.MobileCode_ProjectCodeChangeSet cs ON cs.CodeChangeSetID=b.CodeChangeSetID
 LEFT JOIN MobileCode_ExternalAppVersion xv ON xv.ExternalAppVersionID=b.ExternalAppVersionID
 LEFT JOIN MobileCode_ExternalApp xa ON xa.ExternalAppID=xv.ExternalAppID
 WHERE (@RoleName=N'Admin' OR EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=b.ProjectID AND pm.UserID=@UserID) OR EXISTS(SELECT 1 FROM MobileCode_ExternalAppVersion xv JOIN MobileCode_ExternalAppManager xm ON xm.ExternalAppID=xv.ExternalAppID WHERE xv.ExternalAppVersionID=b.ExternalAppVersionID AND xm.UserID=@UserID))
 ORDER BY b.BuildRequestID DESC;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Review_sp @BuildRequestID INT,@AdminUserID INT,@Status NVARCHAR(20),@Remarks NVARCHAR(1000)=NULL AS
BEGIN SET NOCOUNT ON;
 IF @Status NOT IN(N'Approved',N'Rejected') THROW 50400,N'Invalid review status.',1;
 UPDATE MobileCode_BuildRequest SET ApprovalStatus=@Status,Status=@Status,ReviewedBy=@AdminUserID,ReviewedDate=SYSUTCDATETIME(),ReviewRemarks=@Remarks
 WHERE BuildRequestID=@BuildRequestID AND ApprovalStatus=N'Pending';
 IF @@ROWCOUNT=0 THROW 50409,N'Only pending requests can be reviewed.',1;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Start_sp @BuildRequestID INT,@AdminUserID INT AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 DECLARE @ProjectID INT,@VersionID INT,@EasProfile NVARCHAR(60),@CodeChangeSetID INT,@Found BIT=0,@AttemptNumber INT,@AttemptID INT;
 BEGIN TRAN;
 SELECT @Found=1,@ProjectID=ProjectID,@VersionID=ExternalAppVersionID,@EasProfile=EasProfile,@CodeChangeSetID=CodeChangeSetID FROM MobileCode_BuildRequest WITH(UPDLOCK,HOLDLOCK)
 WHERE BuildRequestID=@BuildRequestID AND ApprovalStatus=N'Approved' AND BuildStatus IN(N'NotStarted',N'Failed');
 IF @Found=0 BEGIN ROLLBACK; THROW 50409,N'Approved request with no active or completed build required.',1; END;
 -- Studio projects: application, screens and tests completed. External app versions were checked at upload and request.
 IF @ProjectID IS NOT NULL AND (NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID AND StatusCode=N'APPLICATION_COMPLETED')
 OR NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0)
 OR EXISTS(SELECT 1 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID
           WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (ss.StatusCode IS NULL OR ss.StatusCode<>N'SCREEN_COMPLETED'))
 OR EXISTS(SELECT 1 FROM MobileCode_Screen s WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0
           AND NOT EXISTS(SELECT 1 FROM MobileCode_FunctionalTestResult t
                          WHERE t.ScreenID=s.ScreenID AND t.Result=N'PASS'
                          AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=s.ScreenID))))
 BEGIN ROLLBACK; THROW 51042,N'Build blocked: application, screens and latest functional tests must all be completed.',1; END;
 UPDATE MobileCode_BuildRequest SET BuildStatus=N'Building',Status=N'Approved' WHERE BuildRequestID=@BuildRequestID;
 SELECT @AttemptNumber=ISNULL(MAX(AttemptNumber),0)+1 FROM MobileCode_BuildAttempt WITH(UPDLOCK,HOLDLOCK) WHERE BuildRequestID=@BuildRequestID;
 INSERT INTO MobileCode_BuildAttempt(BuildRequestID,AttemptNumber,StartedBy,Status) VALUES(@BuildRequestID,@AttemptNumber,@AdminUserID,N'Building');
 SET @AttemptID=CONVERT(INT,SCOPE_IDENTITY());
 COMMIT;
 SELECT @ProjectID AS ProjectID,@VersionID AS ExternalAppVersionID,@EasProfile AS EasProfile,@AttemptID AS AttemptID,@AttemptNumber AS AttemptNumber,@CodeChangeSetID AS CodeChangeSetID;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Log_sp @AttemptID INT,@StepCode NVARCHAR(60),@LogLevel NVARCHAR(12),@Message NVARCHAR(2000) AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_BuildAttempt WHERE AttemptID=@AttemptID) THROW 50409,N'Build attempt not found.',1;
 INSERT INTO MobileCode_BuildLog(AttemptID,StepCode,LogLevel,Message) VALUES(@AttemptID,@StepCode,@LogLevel,LEFT(@Message,2000));
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_Finish_sp @BuildRequestID INT,@AttemptID INT,@Succeeded BIT,@ErrorMessage NVARCHAR(2000)=NULL AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 BEGIN TRAN;
 UPDATE MobileCode_BuildAttempt SET Status=CASE WHEN @Succeeded=1 THEN N'Completed' ELSE N'Failed' END,FinishedDate=SYSUTCDATETIME(),ErrorMessage=LEFT(@ErrorMessage,2000)
 WHERE AttemptID=@AttemptID AND BuildRequestID=@BuildRequestID AND Status=N'Building';
 IF @@ROWCOUNT<>1 BEGIN ROLLBACK; THROW 50409,N'Build attempt is not active.',1; END;
 UPDATE MobileCode_BuildRequest SET BuildStatus=CASE WHEN @Succeeded=1 THEN N'Completed' ELSE N'Failed' END WHERE BuildRequestID=@BuildRequestID AND BuildStatus=N'Building';
 IF @@ROWCOUNT<>1 BEGIN ROLLBACK; THROW 50409,N'Build request is not building.',1; END;
 COMMIT;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_BuildRequest_History_sp @BuildRequestID INT,@UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_BuildRequest b WHERE b.BuildRequestID=@BuildRequestID AND (@RoleName=N'Admin' OR EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=b.ProjectID AND pm.UserID=@UserID) OR EXISTS(SELECT 1 FROM MobileCode_ExternalAppVersion xv JOIN MobileCode_ExternalAppManager xm ON xm.ExternalAppID=xv.ExternalAppID WHERE xv.ExternalAppVersionID=b.ExternalAppVersionID AND xm.UserID=@UserID))) THROW 50403,N'Access denied.',1;
 SELECT AttemptID,AttemptNumber,StartedDate,FinishedDate,Status,ErrorMessage FROM MobileCode_BuildAttempt WHERE BuildRequestID=@BuildRequestID ORDER BY AttemptNumber DESC;
 SELECT l.LogID,l.AttemptID,l.LogTime,l.StepCode,l.LogLevel,l.Message FROM MobileCode_BuildLog l JOIN MobileCode_BuildAttempt a ON a.AttemptID=l.AttemptID WHERE a.BuildRequestID=@BuildRequestID ORDER BY l.LogID;
END
GO

/* =====================================================================
   Expo EAS builds (Increment 93). The Expo token is stored encrypted by the backend (AES-256-GCM);
   ExpoSettings_Get_sp returns the cipher for the backend build service only - no route returns it.
   ===================================================================== */
CREATE OR ALTER PROCEDURE MobileCode_ExpoSettings_Get_sp AS
BEGIN SET NOCOUNT ON;
 SELECT TOP (1) AccountName,TokenCipher,UpdatedAt FROM dbo.MobileCode_ExpoSettings WHERE SettingID=1;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_ExpoSettings_Save_sp @AccountName NVARCHAR(100),@TokenCipher NVARCHAR(MAX),@ChangedBy INT AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF NULLIF(LTRIM(RTRIM(@AccountName)),N'') IS NULL OR NULLIF(@TokenCipher,N'') IS NULL THROW 50400,N'Enter the Expo account and access token.',1;
 BEGIN TRAN;
 UPDATE dbo.MobileCode_ExpoSettings SET AccountName=@AccountName,TokenCipher=@TokenCipher,UpdatedAt=SYSUTCDATETIME() WHERE SettingID=1;
 IF @@ROWCOUNT=0 INSERT dbo.MobileCode_ExpoSettings(SettingID,AccountName,TokenCipher) VALUES(1,@AccountName,@TokenCipher);
 DECLARE @AuditUser NVARCHAR(100)=(SELECT UserName FROM MobileCode_User WHERE UserID=@ChangedBy);
 EXEC MobileCode_AuditLog_Insertsp @ModuleName=N'Expo',@ActionName=N'SettingsSave',@UserName=@AuditUser,@EntityType=N'ExpoAccount',@EntityID=@AccountName;
 COMMIT;
 SELECT @AccountName AS AccountName,CAST(1 AS BIT) AS Configured;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_ExpoBuild_Create_sp @AttemptID INT,@BuildRequestID INT,@ProfileName NVARCHAR(40) AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_BuildAttempt WHERE AttemptID=@AttemptID AND BuildRequestID=@BuildRequestID AND Status=N'Building') THROW 50409,N'Build attempt is not active.',1;
 INSERT dbo.MobileCode_ExpoBuild(AttemptID,BuildRequestID,Status,ProfileName,Phase) VALUES(@AttemptID,@BuildRequestID,N'Preparing',@ProfileName,N'Preparing the app source');
END
GO
/* Monitoring update: NULL keeps the current value. @ClearQueue = 1 clears the queue position / wait (the build left the queue). */
CREATE OR ALTER PROCEDURE MobileCode_ExpoBuild_Update_sp
 @AttemptID INT,@Status NVARCHAR(30)=NULL,@EasBuildID NVARCHAR(100)=NULL,@EasStatus NVARCHAR(30)=NULL,@Phase NVARCHAR(120)=NULL,
 @QueuePosition INT=NULL,@WaitSeconds INT=NULL,@ClearQueue BIT=0,@LogsURL NVARCHAR(2000)=NULL,@ArtifactURL NVARCHAR(2000)=NULL,
 @LogTail NVARCHAR(4000)=NULL,@ExpoProject NVARCHAR(200)=NULL,@ErrorMessage NVARCHAR(2000)=NULL AS
BEGIN SET NOCOUNT ON;
 IF @Status IS NOT NULL AND @Status NOT IN(N'Preparing',N'Queued',N'Building',N'Completed',N'Failed',N'Cancelled') THROW 50400,N'Invalid Expo build status.',1;
 UPDATE dbo.MobileCode_ExpoBuild SET
  Status=COALESCE(@Status,Status),EasBuildID=COALESCE(@EasBuildID,EasBuildID),EasStatus=COALESCE(@EasStatus,EasStatus),Phase=COALESCE(@Phase,Phase),
  QueuePosition=CASE WHEN @ClearQueue=1 THEN NULL ELSE COALESCE(@QueuePosition,QueuePosition) END,
  WaitSeconds=CASE WHEN @ClearQueue=1 THEN NULL ELSE COALESCE(@WaitSeconds,WaitSeconds) END,
  LogsURL=COALESCE(@LogsURL,LogsURL),ArtifactURL=COALESCE(@ArtifactURL,ArtifactURL),LogTail=COALESCE(@LogTail,LogTail),
  ExpoProject=COALESCE(@ExpoProject,ExpoProject),ErrorMessage=COALESCE(LEFT(@ErrorMessage,2000),ErrorMessage),
  LastCheckedAt=SYSUTCDATETIME(),UpdatedAt=SYSUTCDATETIME()
 WHERE AttemptID=@AttemptID;
 IF @@ROWCOUNT=0 THROW 50404,N'Expo build not found.',1;
END
GO
/* Expo builds of one request (Admin, or Project Manager of the project). */
CREATE OR ALTER PROCEDURE MobileCode_ExpoBuild_List_sp @BuildRequestID INT,@UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_BuildRequest b WHERE b.BuildRequestID=@BuildRequestID AND (@RoleName=N'Admin' OR (@RoleName=N'Project Manager' AND (EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=b.ProjectID AND pm.UserID=@UserID) OR EXISTS(SELECT 1 FROM MobileCode_ExternalAppVersion xv JOIN MobileCode_ExternalAppManager xm ON xm.ExternalAppID=xv.ExternalAppID WHERE xv.ExternalAppVersionID=b.ExternalAppVersionID AND xm.UserID=@UserID))))) THROW 50403,N'Access denied.',1;
 SELECT e.AttemptID,e.BuildRequestID,a.AttemptNumber,a.StartedDate,a.FinishedDate,e.Status,e.ProfileName,e.EasBuildID,e.EasStatus,e.Phase,
        e.QueuePosition,e.WaitSeconds,e.LogsURL,e.ArtifactURL,e.LogTail,e.ExpoProject,e.ErrorMessage,e.CreatedAt,e.UpdatedAt,e.LastCheckedAt
 FROM dbo.MobileCode_ExpoBuild e JOIN MobileCode_BuildAttempt a ON a.AttemptID=e.AttemptID
 WHERE e.BuildRequestID=@BuildRequestID ORDER BY e.AttemptID DESC;
END
GO
/* Builds the monitor still follows (also after a Studio restart). */
CREATE OR ALTER PROCEDURE MobileCode_ExpoBuild_ListActive_sp AS
BEGIN SET NOCOUNT ON;
 SELECT e.AttemptID,e.BuildRequestID,e.Status,e.EasBuildID,e.EasStatus,e.Phase,e.UpdatedAt,a.StartedDate
 FROM dbo.MobileCode_ExpoBuild e JOIN MobileCode_BuildAttempt a ON a.AttemptID=e.AttemptID
 WHERE e.Status IN(N'Preparing',N'Queued',N'Building') AND a.Status=N'Building' ORDER BY e.AttemptID;
END
GO

/* =====================================================================
   External apps (Increment 95): Expo apps developed outside the Studio. The Admin registers an app and its
   Project Managers; a PM uploads versions (ZIP kept in a server folder; the backend checks it before recording it).
   ===================================================================== */
CREATE OR ALTER PROCEDURE MobileCode_ExternalApp_List_sp @UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 SELECT a.ExternalAppID,a.AppName,a.AndroidPackage,a.Description,a.IsActive,a.CreatedAt,a.UpdatedAt,
        (SELECT COUNT(*) FROM MobileCode_ExternalAppVersion v WHERE v.ExternalAppID=a.ExternalAppID) AS VersionCount,
        lv.VersionLabel AS LatestVersion,lv.Status AS LatestStatus,lv.UploadedAt AS LatestUploadedAt,
        STUFF((SELECT N', '+u.UserName FROM MobileCode_ExternalAppManager m JOIN MobileCode_User u ON u.UserID=m.UserID
               WHERE m.ExternalAppID=a.ExternalAppID ORDER BY u.UserName FOR XML PATH(''),TYPE).value('.','NVARCHAR(1000)'),1,2,N'') AS Managers,
        (SELECT m.UserID AS userId FROM MobileCode_ExternalAppManager m WHERE m.ExternalAppID=a.ExternalAppID FOR JSON PATH) AS ManagersJson
 FROM MobileCode_ExternalApp a
 OUTER APPLY (SELECT TOP (1) v.VersionLabel,v.Status,v.UploadedAt FROM MobileCode_ExternalAppVersion v WHERE v.ExternalAppID=a.ExternalAppID ORDER BY v.ExternalAppVersionID DESC) lv
 WHERE @RoleName=N'Admin' OR EXISTS(SELECT 1 FROM MobileCode_ExternalAppManager m WHERE m.ExternalAppID=a.ExternalAppID AND m.UserID=@UserID)
 ORDER BY a.AppName;
END
GO
/* Admin: register or change an app and its Project Managers (@ManagersJson = [1,5,7]). */
CREATE OR ALTER PROCEDURE MobileCode_ExternalApp_Save_sp
 @ExternalAppID INT=NULL,@AppName NVARCHAR(120),@AndroidPackage NVARCHAR(200),@Description NVARCHAR(500)=NULL,@IsActive BIT=1,
 @ManagersJson NVARCHAR(2000)=N'[]',@ChangedBy INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF @RoleName<>N'Admin' THROW 50403,N'Only the Admin registers external apps.',1;
 IF NULLIF(LTRIM(RTRIM(@AppName)),N'') IS NULL OR NULLIF(LTRIM(RTRIM(@AndroidPackage)),N'') IS NULL THROW 50400,N'Enter the app name and its Android package.',1;
 IF ISJSON(@ManagersJson)<>1 THROW 50400,N'Invalid Project Manager list.',1;
 DECLARE @Managers TABLE(UserID INT PRIMARY KEY);
 INSERT @Managers(UserID) SELECT DISTINCT TRY_CONVERT(INT,[value]) FROM OPENJSON(@ManagersJson) WHERE TRY_CONVERT(INT,[value]) IS NOT NULL;
 IF NOT EXISTS(SELECT 1 FROM @Managers) THROW 50400,N'Assign at least one Project Manager.',1;
 IF EXISTS(SELECT 1 FROM @Managers m LEFT JOIN MobileCode_User u ON u.UserID=m.UserID AND u.RoleName=N'Project Manager' AND u.IsActive=1 WHERE u.UserID IS NULL)
  THROW 50400,N'Every assigned user must be an active Project Manager.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_ExternalApp WHERE AndroidPackage=@AndroidPackage AND ExternalAppID<>ISNULL(@ExternalAppID,0))
  THROW 50409,N'Another external app already uses this Android package.',1;
 IF EXISTS(SELECT 1 FROM MobileCode_Project WHERE AndroidPackage=@AndroidPackage AND IsDeleted=0)
  THROW 50409,N'A Studio project already uses this Android package.',1;
 BEGIN TRAN;
 IF @ExternalAppID IS NULL
 BEGIN
  INSERT MobileCode_ExternalApp(AppName,AndroidPackage,Description,IsActive,CreatedBy) VALUES(@AppName,@AndroidPackage,@Description,@IsActive,@ChangedBy);
  SET @ExternalAppID=CONVERT(INT,SCOPE_IDENTITY());
 END
 ELSE
 BEGIN
  -- The package cannot change once a version exists (the uploaded ZIPs were checked against it).
  IF EXISTS(SELECT 1 FROM MobileCode_ExternalApp a WHERE a.ExternalAppID=@ExternalAppID AND a.AndroidPackage<>@AndroidPackage)
     AND EXISTS(SELECT 1 FROM MobileCode_ExternalAppVersion WHERE ExternalAppID=@ExternalAppID)
   BEGIN ROLLBACK; THROW 50409,N'The Android package cannot change after versions were uploaded.',1; END;
  UPDATE MobileCode_ExternalApp SET AppName=@AppName,AndroidPackage=@AndroidPackage,Description=@Description,IsActive=@IsActive,UpdatedAt=SYSUTCDATETIME()
  WHERE ExternalAppID=@ExternalAppID;
  IF @@ROWCOUNT=0 BEGIN ROLLBACK; THROW 50404,N'External app not found.',1; END;
 END;
 DELETE m FROM MobileCode_ExternalAppManager m WHERE m.ExternalAppID=@ExternalAppID AND NOT EXISTS(SELECT 1 FROM @Managers x WHERE x.UserID=m.UserID);
 INSERT MobileCode_ExternalAppManager(ExternalAppID,UserID) SELECT @ExternalAppID,x.UserID FROM @Managers x
  WHERE NOT EXISTS(SELECT 1 FROM MobileCode_ExternalAppManager m WHERE m.ExternalAppID=@ExternalAppID AND m.UserID=x.UserID);
 DECLARE @AuditUser NVARCHAR(100)=(SELECT UserName FROM MobileCode_User WHERE UserID=@ChangedBy),@Entity NVARCHAR(50)=CONVERT(NVARCHAR(50),@ExternalAppID);
 EXEC MobileCode_AuditLog_Insertsp @ModuleName=N'ExternalApps',@ActionName=N'Save',@UserName=@AuditUser,@EntityType=N'ExternalApp',@EntityID=@Entity,@Details=@AndroidPackage;
 COMMIT;
 SELECT @ExternalAppID AS ExternalAppID;
END
GO
/* One app with its managers and versions (Admin, or a Project Manager of the app). */
CREATE OR ALTER PROCEDURE MobileCode_ExternalApp_Get_sp @ExternalAppID INT,@UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ExternalApp WHERE ExternalAppID=@ExternalAppID) THROW 50404,N'External app not found.',1;
 IF @RoleName<>N'Admin' AND NOT EXISTS(SELECT 1 FROM MobileCode_ExternalAppManager WHERE ExternalAppID=@ExternalAppID AND UserID=@UserID)
  THROW 50403,N'You are not a Project Manager of this app.',1;
 SELECT ExternalAppID,AppName,AndroidPackage,Description,IsActive,CreatedAt,UpdatedAt FROM MobileCode_ExternalApp WHERE ExternalAppID=@ExternalAppID;
 SELECT m.UserID,u.UserName,u.DisplayName FROM MobileCode_ExternalAppManager m JOIN MobileCode_User u ON u.UserID=m.UserID WHERE m.ExternalAppID=@ExternalAppID ORDER BY u.UserName;
 SELECT v.ExternalAppVersionID,v.VersionLabel,v.Notes,v.FileName,v.SizeBytes,v.Checksum,v.TestedLocally,v.Status,v.CheckResultJson,
        v.AppConfigName,v.AppVersion,v.ExpoOwner,v.ExpoProjectID,v.PackageManager,v.EasProfilesJson,v.UploadedAt,u.UserName AS UploadedByName,
        (SELECT TOP (1) b.BuildRequestID FROM MobileCode_BuildRequest b WHERE b.ExternalAppVersionID=v.ExternalAppVersionID ORDER BY b.BuildRequestID DESC) AS BuildRequestID
 FROM MobileCode_ExternalAppVersion v JOIN MobileCode_User u ON u.UserID=v.UploadedBy
 WHERE v.ExternalAppID=@ExternalAppID ORDER BY v.ExternalAppVersionID DESC;
END
GO
/* Records an uploaded version after the backend checked the ZIP (Ready or Rejected with the reasons). */
CREATE OR ALTER PROCEDURE MobileCode_ExternalAppVersion_Add_sp
 @ExternalAppID INT,@VersionLabel NVARCHAR(40),@Notes NVARCHAR(1000)=NULL,@FileName NVARCHAR(260),@SizeBytes BIGINT,@Checksum CHAR(64),
 @TestedLocally BIT,@Status NVARCHAR(20),@CheckResultJson NVARCHAR(MAX)=NULL,@AppConfigName NVARCHAR(120)=NULL,@AppVersion NVARCHAR(40)=NULL,
 @ExpoOwner NVARCHAR(100)=NULL,@ExpoProjectID NVARCHAR(100)=NULL,@PackageManager NVARCHAR(10)=NULL,@EasProfilesJson NVARCHAR(2000)=NULL,
 @UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON; SET XACT_ABORT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ExternalApp WHERE ExternalAppID=@ExternalAppID AND IsActive=1) THROW 50404,N'External app not found or not active.',1;
 IF @RoleName<>N'Admin' AND NOT EXISTS(SELECT 1 FROM MobileCode_ExternalAppManager WHERE ExternalAppID=@ExternalAppID AND UserID=@UserID)
  THROW 50403,N'You are not a Project Manager of this app.',1;
 IF NULLIF(LTRIM(RTRIM(@VersionLabel)),N'') IS NULL THROW 50400,N'Enter a version label (e.g. 1.4.0).',1;
 IF EXISTS(SELECT 1 FROM MobileCode_ExternalAppVersion WHERE ExternalAppID=@ExternalAppID AND VersionLabel=@VersionLabel)
  THROW 50409,N'This version label is already used for the app. Use a new label.',1;
 IF @Status NOT IN (N'Ready',N'Rejected') THROW 50400,N'Invalid version status.',1;
 BEGIN TRAN;
 INSERT MobileCode_ExternalAppVersion(ExternalAppID,VersionLabel,Notes,FileName,SizeBytes,Checksum,TestedLocally,Status,CheckResultJson,
   AppConfigName,AppVersion,ExpoOwner,ExpoProjectID,PackageManager,EasProfilesJson,UploadedBy)
 VALUES(@ExternalAppID,@VersionLabel,@Notes,@FileName,@SizeBytes,@Checksum,@TestedLocally,@Status,@CheckResultJson,
   @AppConfigName,@AppVersion,@ExpoOwner,@ExpoProjectID,@PackageManager,@EasProfilesJson,@UserID);
 DECLARE @VersionID INT=CONVERT(INT,SCOPE_IDENTITY());
 DECLARE @AuditUser NVARCHAR(100)=(SELECT UserName FROM MobileCode_User WHERE UserID=@UserID),@Entity NVARCHAR(50)=CONVERT(NVARCHAR(50),@VersionID),
         @Detail NVARCHAR(400)=CONCAT(@VersionLabel,N' ',@Status,N' sha256 ',@Checksum);
 EXEC MobileCode_AuditLog_Insertsp @ModuleName=N'ExternalApps',@ActionName=N'UploadVersion',@UserName=@AuditUser,@EntityType=N'ExternalAppVersion',@EntityID=@Entity,@Details=@Detail;
 COMMIT;
 SELECT @VersionID AS ExternalAppVersionID;
END
GO
/* One version with its app (Admin, or a Project Manager of the app): used to build and to download the ZIP. */
CREATE OR ALTER PROCEDURE MobileCode_ExternalAppVersion_Get_sp @ExternalAppVersionID INT,@UserID INT,@RoleName NVARCHAR(50) AS
BEGIN SET NOCOUNT ON;
 DECLARE @AppID INT=(SELECT ExternalAppID FROM MobileCode_ExternalAppVersion WHERE ExternalAppVersionID=@ExternalAppVersionID);
 IF @AppID IS NULL THROW 50404,N'App version not found.',1;
 IF @RoleName<>N'Admin' AND NOT EXISTS(SELECT 1 FROM MobileCode_ExternalAppManager WHERE ExternalAppID=@AppID AND UserID=@UserID)
  THROW 50403,N'You are not a Project Manager of this app.',1;
 SELECT v.ExternalAppVersionID,v.ExternalAppID,a.AppName,a.AndroidPackage,v.VersionLabel,v.FileName,v.SizeBytes,v.Checksum,v.Status,v.TestedLocally,
        v.AppConfigName,v.AppVersion,v.ExpoOwner,v.ExpoProjectID,v.PackageManager,v.EasProfilesJson
 FROM MobileCode_ExternalAppVersion v JOIN MobileCode_ExternalApp a ON a.ExternalAppID=v.ExternalAppID WHERE v.ExternalAppVersionID=@ExternalAppVersionID;
END
GO

/* =====================================================================
   Build variables (Increment 98): per Studio project or external app; values encrypted by the backend.
   List never returns values. Access: Admin, or a Project Manager of that project / external app.
   ===================================================================== */
CREATE OR ALTER PROCEDURE MobileCode_BuildVariable_CheckAccess_sp
    @ProjectID INT = NULL, @ExternalAppID INT = NULL, @UserID INT, @RoleName NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    IF (@ProjectID IS NULL AND @ExternalAppID IS NULL) OR (@ProjectID IS NOT NULL AND @ExternalAppID IS NOT NULL)
        THROW 50400, N'Choose the project or the external app.', 1;
    IF @ProjectID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'The project was not found.', 1;
    IF @ExternalAppID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.MobileCode_ExternalApp WHERE ExternalAppID = @ExternalAppID)
        THROW 50404, N'External app not found.', 1;
    IF @RoleName <> N'Admin'
       AND NOT (@RoleName = N'Project Manager' AND (
            (@ProjectID IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.MobileCode_ProjectManager WHERE ProjectID = @ProjectID AND UserID = @UserID))
         OR (@ExternalAppID IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.MobileCode_ExternalAppManager WHERE ExternalAppID = @ExternalAppID AND UserID = @UserID))))
        THROW 50403, N'Only the Admin or a Project Manager of this app can see or change its build variables.', 1;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_BuildVariable_List_sp
    @ProjectID INT = NULL, @ExternalAppID INT = NULL, @UserID INT, @RoleName NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    EXEC MobileCode_BuildVariable_CheckAccess_sp @ProjectID = @ProjectID, @ExternalAppID = @ExternalAppID, @UserID = @UserID, @RoleName = @RoleName;
    SELECT v.VarName, v.UpdatedAt, u.UserName AS UpdatedByName
    FROM dbo.MobileCode_BuildVariable v LEFT JOIN dbo.MobileCode_User u ON u.UserID = v.UpdatedBy
    WHERE (@ProjectID IS NOT NULL AND v.ProjectID = @ProjectID) OR (@ExternalAppID IS NOT NULL AND v.ExternalAppID = @ExternalAppID)
    ORDER BY v.VarName;
END
GO

/* Adds or replaces one variable (the value is already encrypted by the backend). */
CREATE OR ALTER PROCEDURE MobileCode_BuildVariable_Save_sp
    @ProjectID INT = NULL, @ExternalAppID INT = NULL, @VarName NVARCHAR(64), @ValueEncrypted NVARCHAR(MAX), @UserID INT, @RoleName NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    EXEC MobileCode_BuildVariable_CheckAccess_sp @ProjectID = @ProjectID, @ExternalAppID = @ExternalAppID, @UserID = @UserID, @RoleName = @RoleName;
    IF @VarName IS NULL OR @VarName COLLATE Latin1_General_BIN NOT LIKE N'[A-Z]%' OR @VarName COLLATE Latin1_General_BIN LIKE N'%[^A-Z0-9_]%'
        THROW 50400, N'Variable names use capital letters, digits and _ (e.g. EXPO_PUBLIC_API_AUTH_TOKEN).', 1;
    IF NULLIF(@ValueEncrypted, N'') IS NULL THROW 50400, N'Enter the value.', 1;
    BEGIN TRANSACTION;
    UPDATE dbo.MobileCode_BuildVariable WITH (UPDLOCK, HOLDLOCK)
    SET ValueEncrypted = @ValueEncrypted, UpdatedBy = @UserID, UpdatedAt = SYSUTCDATETIME()
    WHERE VarName = @VarName AND ((@ProjectID IS NOT NULL AND ProjectID = @ProjectID) OR (@ExternalAppID IS NOT NULL AND ExternalAppID = @ExternalAppID));
    IF @@ROWCOUNT = 0
        INSERT dbo.MobileCode_BuildVariable (ProjectID, ExternalAppID, VarName, ValueEncrypted, UpdatedBy)
        VALUES (@ProjectID, @ExternalAppID, @VarName, @ValueEncrypted, @UserID);
    DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM dbo.MobileCode_User WHERE UserID = @UserID);
    DECLARE @Entity NVARCHAR(50) = CAST(COALESCE(@ProjectID, @ExternalAppID) AS NVARCHAR(50));
    DECLARE @EntityType NVARCHAR(50) = CASE WHEN @ProjectID IS NOT NULL THEN N'Project' ELSE N'ExternalApp' END;
    EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'BuildVariables', @ActionName = N'Save', @UserName = @AuditUser,
         @EntityType = @EntityType, @EntityID = @Entity, @Details = @VarName, @ProjectID = @ProjectID;
    COMMIT TRANSACTION;
    SELECT CAST(1 AS BIT) AS Saved;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_BuildVariable_Delete_sp
    @ProjectID INT = NULL, @ExternalAppID INT = NULL, @VarName NVARCHAR(64), @UserID INT, @RoleName NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    EXEC MobileCode_BuildVariable_CheckAccess_sp @ProjectID = @ProjectID, @ExternalAppID = @ExternalAppID, @UserID = @UserID, @RoleName = @RoleName;
    DELETE dbo.MobileCode_BuildVariable
    WHERE VarName = @VarName AND ((@ProjectID IS NOT NULL AND ProjectID = @ProjectID) OR (@ExternalAppID IS NOT NULL AND ExternalAppID = @ExternalAppID));
    DECLARE @Deleted INT = @@ROWCOUNT;
    IF @Deleted > 0
    BEGIN
        DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM dbo.MobileCode_User WHERE UserID = @UserID);
        DECLARE @Entity NVARCHAR(50) = CAST(COALESCE(@ProjectID, @ExternalAppID) AS NVARCHAR(50));
        DECLARE @EntityType NVARCHAR(50) = CASE WHEN @ProjectID IS NOT NULL THEN N'Project' ELSE N'ExternalApp' END;
        EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'BuildVariables', @ActionName = N'Delete', @UserName = @AuditUser,
             @EntityType = @EntityType, @EntityID = @Entity, @Details = @VarName, @ProjectID = @ProjectID;
    END;
    SELECT @Deleted AS Deleted;
END
GO

/* Backend build step only (the Admin started the build): names and encrypted values. */
CREATE OR ALTER PROCEDURE MobileCode_BuildVariable_GetForBuild_sp
    @ProjectID INT = NULL, @ExternalAppID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SELECT VarName, ValueEncrypted FROM dbo.MobileCode_BuildVariable
    WHERE (@ProjectID IS NOT NULL AND ProjectID = @ProjectID) OR (@ExternalAppID IS NOT NULL AND ExternalAppID = @ExternalAppID)
    ORDER BY VarName;
END
GO

/* =====================================================================
   Project execution mode and the Generic API contract (Project > Execution Mode).
   Get_sp never returns secrets; GetSecret_sp is for the backend adapter only.
   ===================================================================== */
CREATE OR ALTER PROCEDURE MobileCode_ProjectExecutionMode_Get_sp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT ProjectID, ExecutionMode, GenericApiUrlDev, GenericApiUrlTest, GenericApiUrlProd, ContractJson,
           AuthType, AuthHeaderName, AppConnection,
           CAST(CASE WHEN SecretEncrypted IS NULL THEN 0 ELSE 1 END AS BIT) AS HasSecret,
           CAST(CASE WHEN TestTokenEncrypted IS NULL THEN 0 ELSE 1 END AS BIT) AS HasTestToken,
           UpdatedAtUtc
    FROM dbo.MobileCode_ProjectExecutionMode
    WHERE ProjectID = @ProjectID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ProjectExecutionMode_GetSecret_sp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT ExecutionMode, GenericApiUrlDev, GenericApiUrlTest, GenericApiUrlProd, ContractJson,
           AuthType, AuthHeaderName, UsernameEncrypted, SecretEncrypted, TestTokenEncrypted, AppConnection
    FROM dbo.MobileCode_ProjectExecutionMode
    WHERE ProjectID = @ProjectID;
END
GO

/* @KeepSecret = 1: keep the stored secret (the form sent no new one). AuthType 'None' clears it.
   Test token (Increment 96): @TestTokenAction 'Keep' (default), 'Set' (@TestTokenEncrypted) or 'Clear'. */
CREATE OR ALTER PROCEDURE MobileCode_ProjectExecutionMode_Save_sp
    @ProjectID         INT,
    @ExecutionMode     VARCHAR(20),
    @GenericApiUrlDev  NVARCHAR(400) = NULL,
    @GenericApiUrlTest NVARCHAR(400) = NULL,
    @GenericApiUrlProd NVARCHAR(400) = NULL,
    @ContractJson      NVARCHAR(MAX) = NULL,
    @AuthType          VARCHAR(12)   = 'None',
    @AuthHeaderName    NVARCHAR(64)  = NULL,
    @UsernameEncrypted NVARCHAR(MAX) = NULL,
    @SecretEncrypted   NVARCHAR(MAX) = NULL,
    @KeepSecret        BIT           = 1,
    @TestTokenEncrypted NVARCHAR(MAX) = NULL,
    @TestTokenAction   VARCHAR(5)    = 'Keep',
    @UpdatedBy         INT,
    @AppConnection     VARCHAR(10)   = NULL      -- STUDIO / DIRECT; NULL keeps the saved value
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF @ExecutionMode NOT IN ('DIRECT_SP','REST_API','GENERIC_API') THROW 51420, N'Select Direct SP, API Call or Generic API.', 1;
    IF @AuthType NOT IN ('None','ApiKey','Bearer','Basic') THROW 51421, N'Unknown authentication type.', 1;
    IF @ContractJson IS NOT NULL AND ISJSON(@ContractJson) <> 1 THROW 51422, N'The Generic API mapping must be JSON.', 1;
    IF @TestTokenAction NOT IN ('Keep','Set','Clear') OR (@TestTokenAction = 'Set' AND @TestTokenEncrypted IS NULL)
        THROW 51423, N'Invalid test token change.', 1;
    IF @AppConnection IS NOT NULL AND @AppConnection NOT IN ('STUDIO','DIRECT') THROW 51424, N'Choose how apps connect: through the Studio server or directly.', 1;
    DECLARE @Connection VARCHAR(10) = COALESCE(@AppConnection, (SELECT AppConnection FROM dbo.MobileCode_ProjectExecutionMode WHERE ProjectID = @ProjectID), 'STUDIO');
    -- Direct: the app itself calls the Generic API, so a shared key would be inside the APK.
    IF @Connection = 'DIRECT' AND @ExecutionMode = 'GENERIC_API' AND @AuthType <> 'None'
        THROW 51425, N'Apps that call the Generic API directly cannot use a shared key (it would be inside the APK). Set the sign-in to None and use a per-user token, or connect through the Studio server.', 1;

    BEGIN TRANSACTION;
    UPDATE dbo.MobileCode_ProjectExecutionMode WITH (UPDLOCK, HOLDLOCK)
    SET ExecutionMode = @ExecutionMode,
        GenericApiUrlDev = @GenericApiUrlDev, GenericApiUrlTest = @GenericApiUrlTest, GenericApiUrlProd = @GenericApiUrlProd,
        ContractJson = @ContractJson,
        AuthType = @AuthType,
        AuthHeaderName = CASE WHEN @AuthType = 'ApiKey' THEN @AuthHeaderName END,
        UsernameEncrypted = CASE WHEN @AuthType <> 'Basic' THEN NULL WHEN @KeepSecret = 1 AND @UsernameEncrypted IS NULL THEN UsernameEncrypted ELSE @UsernameEncrypted END,
        SecretEncrypted = CASE WHEN @AuthType = 'None' THEN NULL WHEN @KeepSecret = 1 AND @SecretEncrypted IS NULL THEN SecretEncrypted ELSE @SecretEncrypted END,
        TestTokenEncrypted = CASE @TestTokenAction WHEN 'Set' THEN @TestTokenEncrypted WHEN 'Clear' THEN NULL ELSE TestTokenEncrypted END,
        AppConnection = @Connection,
        UpdatedBy = @UpdatedBy, UpdatedAtUtc = SYSUTCDATETIME()
    WHERE ProjectID = @ProjectID;
    IF @@ROWCOUNT = 0
        INSERT dbo.MobileCode_ProjectExecutionMode (ProjectID, ExecutionMode, GenericApiUrlDev, GenericApiUrlTest, GenericApiUrlProd,
               ContractJson, AuthType, AuthHeaderName, UsernameEncrypted, SecretEncrypted, TestTokenEncrypted, AppConnection, UpdatedBy)
        VALUES (@ProjectID, @ExecutionMode, @GenericApiUrlDev, @GenericApiUrlTest, @GenericApiUrlProd, @ContractJson, @AuthType,
                CASE WHEN @AuthType = 'ApiKey' THEN @AuthHeaderName END,
                CASE WHEN @AuthType = 'Basic' THEN @UsernameEncrypted END,
                CASE WHEN @AuthType = 'None' THEN NULL ELSE @SecretEncrypted END,
                CASE WHEN @TestTokenAction = 'Set' THEN @TestTokenEncrypted END, @Connection, @UpdatedBy);
    DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM MobileCode_User WHERE UserID = @UpdatedBy);
    DECLARE @AuditEntity NVARCHAR(50) = CAST(@ProjectID AS NVARCHAR(50));
    EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'Projects', @ActionName = N'ExecutionModeSave',
         @UserName = @AuditUser, @EntityType = N'Project', @EntityID = @AuditEntity, @ProjectID = @ProjectID;
    COMMIT TRANSACTION;
    SELECT CAST(1 AS BIT) AS Saved;
END
GO

/* =====================================================================================================
   App sign-in (Increment 90): login settings per project, sessions (token hash only), device blocks.
   ===================================================================================================== */
CREATE OR ALTER PROCEDURE MobileCode_ProjectAppLogin_Get_sp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT ProjectID, IsEnabled, LoginOperationKey, UserIdColumn, SessionHours,
           TokenColumn, TokenOperationKey, UserIdParameter, DeviceIdParameter, UpdatedAtUtc
    FROM dbo.MobileCode_ProjectAppLogin WHERE ProjectID = @ProjectID;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_ProjectAppLogin_Save_sp
    @ProjectID INT, @IsEnabled BIT, @LoginOperationKey NVARCHAR(300), @UserIdColumn NVARCHAR(128), @SessionHours INT, @UpdatedBy INT,
    @TokenColumn NVARCHAR(128) = NULL, @TokenOperationKey NVARCHAR(300) = NULL,
    @UserIdParameter NVARCHAR(128) = N'UserID', @DeviceIdParameter NVARCHAR(128) = N'DeviceID'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, 'The project was not found.', 1;
    IF @SessionHours IS NULL OR @SessionHours NOT BETWEEN 1 AND 720
        THROW 50400, 'Session length must be 1 to 720 hours.', 1;
    IF NULLIF(LTRIM(RTRIM(@UserIdColumn)), N'') IS NULL OR @UserIdColumn LIKE N'%[^A-Za-z0-9_]%'
        THROW 50400, 'Enter the result column that holds the user ID (letters, digits, _).', 1;
    -- The login call must be one of the project's allowed procedures.
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_ProjectAllowedProcedure a
                   WHERE a.ProjectID = @ProjectID
                     AND CAST(a.ConnectionID AS NVARCHAR(12)) + N':' + a.SchemaName + N'.' + a.ProcedureName = @LoginOperationKey)
        THROW 50400, 'Choose the login procedure from the project''s allowed procedures.', 1;
    SET @TokenColumn = NULLIF(LTRIM(RTRIM(@TokenColumn)), N'');
    SET @TokenOperationKey = NULLIF(LTRIM(RTRIM(@TokenOperationKey)), N'');
    SET @UserIdParameter = ISNULL(NULLIF(LTRIM(RTRIM(@UserIdParameter)), N''), N'UserID');
    SET @DeviceIdParameter = ISNULL(LTRIM(RTRIM(@DeviceIdParameter)), N'');
    IF @TokenColumn LIKE N'%[^A-Za-z0-9_]%' OR @UserIdParameter LIKE N'%[^A-Za-z0-9_]%' OR @DeviceIdParameter LIKE N'%[^A-Za-z0-9_]%'
        THROW 50400, 'Token column and parameter names may use letters, digits and _ only.', 1;
    IF @DeviceIdParameter <> N'' AND @DeviceIdParameter = @UserIdParameter
        THROW 50400, 'The user ID and device ID parameter names must differ.', 1;
    IF @TokenOperationKey IS NOT NULL AND @TokenColumn IS NULL
        THROW 50400, 'Enter the token column before choosing a token procedure.', 1;
    IF @TokenOperationKey IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.MobileCode_ProjectAllowedProcedure a
                   WHERE a.ProjectID = @ProjectID
                     AND CAST(a.ConnectionID AS NVARCHAR(12)) + N':' + a.SchemaName + N'.' + a.ProcedureName = @TokenOperationKey)
        THROW 50400, 'Choose the token procedure from the project''s allowed procedures.', 1;
    BEGIN TRANSACTION;
    UPDATE dbo.MobileCode_ProjectAppLogin
    SET IsEnabled = @IsEnabled, LoginOperationKey = @LoginOperationKey, UserIdColumn = @UserIdColumn,
        SessionHours = @SessionHours, TokenColumn = @TokenColumn, TokenOperationKey = @TokenOperationKey,
        UserIdParameter = @UserIdParameter, DeviceIdParameter = @DeviceIdParameter,
        UpdatedBy = @UpdatedBy, UpdatedAtUtc = SYSUTCDATETIME()
    WHERE ProjectID = @ProjectID;
    IF @@ROWCOUNT = 0
        INSERT dbo.MobileCode_ProjectAppLogin (ProjectID, IsEnabled, LoginOperationKey, UserIdColumn, SessionHours,
               TokenColumn, TokenOperationKey, UserIdParameter, DeviceIdParameter, UpdatedBy)
        VALUES (@ProjectID, @IsEnabled, @LoginOperationKey, @UserIdColumn, @SessionHours,
                @TokenColumn, @TokenOperationKey, @UserIdParameter, @DeviceIdParameter, @UpdatedBy);
    DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM MobileCode_User WHERE UserID = @UpdatedBy);
    DECLARE @AuditEntity NVARCHAR(50) = CAST(@ProjectID AS NVARCHAR(50));
    EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'Projects', @ActionName = N'AppLoginSave',
         @UserName = @AuditUser, @EntityType = N'Project', @EntityID = @AuditEntity, @ProjectID = @ProjectID;
    COMMIT TRANSACTION;
    SELECT CAST(1 AS BIT) AS Saved;
END
GO

/* Opens a session after the company login said OK. A blocked device gets no session. */
CREATE OR ALTER PROCEDURE MobileCode_AppSession_Create_sp
    @ProjectID INT, @TokenHash BINARY(32), @UserID NVARCHAR(128), @DeviceID NVARCHAR(128),
    @Platform NVARCHAR(20) = NULL, @DeviceName NVARCHAR(100) = NULL, @AppVersion NVARCHAR(30) = NULL,
    @Environment NVARCHAR(20), @SessionHours INT, @ApiTokenEncrypted NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM dbo.MobileCode_AppDeviceBlock WHERE ProjectID = @ProjectID AND DeviceID = @DeviceID)
        THROW 50403, 'This device is blocked for the app. Contact the administrator.', 1;
    IF NULLIF(LTRIM(RTRIM(@UserID)), N'') IS NULL THROW 50400, 'The login did not return a user ID.', 1;
    INSERT dbo.MobileCode_AppSession (ProjectID, TokenHash, UserID, DeviceID, Platform, DeviceName, AppVersion, Environment, ExpiresAtUtc, ApiTokenEncrypted)
    VALUES (@ProjectID, @TokenHash, @UserID, @DeviceID, @Platform, @DeviceName, @AppVersion, @Environment,
            DATEADD(HOUR, @SessionHours, SYSUTCDATETIME()), @ApiTokenEncrypted);
    SELECT CAST(SCOPE_IDENTITY() AS BIGINT) AS SessionID, DATEADD(HOUR, @SessionHours, SYSUTCDATETIME()) AS ExpiresAtUtc;
END
GO

/* Session of a token for each app call: active (not expired, not signed out, device not blocked) or no row.
   LastSeen is written at most once a minute. */
CREATE OR ALTER PROCEDURE MobileCode_AppSession_Validate_sp
    @TokenHash BINARY(32)
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE dbo.MobileCode_AppSession SET LastSeenAtUtc = SYSUTCDATETIME()
    WHERE TokenHash = @TokenHash AND RevokedAtUtc IS NULL AND ExpiresAtUtc > SYSUTCDATETIME()
      AND LastSeenAtUtc < DATEADD(MINUTE, -1, SYSUTCDATETIME());
    SELECT s.SessionID, s.ProjectID, s.UserID, s.DeviceID, s.Environment, s.ExpiresAtUtc,
           CASE WHEN s.RevokedAtUtc IS NULL AND s.ExpiresAtUtc > SYSUTCDATETIME() THEN s.ApiTokenEncrypted END AS ApiTokenEncrypted,
           -- A blocked device's sessions are also signed out; the block is the reason the user should see.
           CASE WHEN b.DeviceID IS NOT NULL THEN 'DEVICE_BLOCKED'
                WHEN s.RevokedAtUtc IS NOT NULL THEN 'SIGNED_OUT'
                WHEN s.ExpiresAtUtc <= SYSUTCDATETIME() THEN 'EXPIRED'
                ELSE 'ACTIVE' END AS SessionState
    FROM dbo.MobileCode_AppSession s
    LEFT JOIN dbo.MobileCode_AppDeviceBlock b ON b.ProjectID = s.ProjectID AND b.DeviceID = s.DeviceID
    WHERE s.TokenHash = @TokenHash;
END
GO

/* App log (installed apps send errors that never reached the server): is this a real project that may log?
   No row = unknown or deleted project. The app's Android package must match when both are known. */
CREATE OR ALTER PROCEDURE MobileCode_AppLog_CheckProject_sp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT ProjectID, Status, AndroidPackage
    FROM dbo.MobileCode_Project
    WHERE ProjectID = @ProjectID AND IsDeleted = 0;
END
GO

/* Sign out: one session by token (the app's Logout), one session by ID, or every session of a user (Admin / PM). */
CREATE OR ALTER PROCEDURE MobileCode_AppSession_Revoke_sp
    @ProjectID INT = NULL, @TokenHash BINARY(32) = NULL, @SessionID BIGINT = NULL, @UserID NVARCHAR(128) = NULL,
    @Reason NVARCHAR(200), @RevokedBy INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF @TokenHash IS NULL AND (@ProjectID IS NULL OR (@SessionID IS NULL AND @UserID IS NULL))
        THROW 50400, 'Choose the session or the user to sign out.', 1;
    UPDATE dbo.MobileCode_AppSession
    SET RevokedAtUtc = SYSUTCDATETIME(), RevokedReason = @Reason, ApiTokenEncrypted = NULL -- the user's API token is not kept after sign-out
    WHERE RevokedAtUtc IS NULL
      AND ((@TokenHash IS NOT NULL AND TokenHash = @TokenHash)
        OR (@TokenHash IS NULL AND ProjectID = @ProjectID AND (SessionID = @SessionID OR (@SessionID IS NULL AND UserID = @UserID))));
    DECLARE @Count INT = @@ROWCOUNT;
    IF @RevokedBy IS NOT NULL
    BEGIN
        DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM MobileCode_User WHERE UserID = @RevokedBy);
        DECLARE @AuditEntity NVARCHAR(50) = LEFT(COALESCE(@UserID, CAST(@SessionID AS NVARCHAR(30))), 50);
        EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'AppSessions', @ActionName = N'SignOut',
             @UserName = @AuditUser, @EntityType = N'AppSession', @EntityID = @AuditEntity, @ProjectID = @ProjectID;
    END;
    SELECT @Count AS SignedOut;
END
GO

CREATE OR ALTER PROCEDURE MobileCode_AppSession_List_sp
    @ProjectID INT, @ActiveOnly BIT = 1, @Search NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @Search = NULLIF(LTRIM(RTRIM(@Search)), N'');
    SELECT TOP (500) s.SessionID, s.UserID, s.DeviceID, s.Platform, s.DeviceName, s.AppVersion, s.Environment,
           s.CreatedAtUtc, s.LastSeenAtUtc, s.ExpiresAtUtc, s.RevokedAtUtc, s.RevokedReason,
           CASE WHEN s.RevokedAtUtc IS NOT NULL THEN 'Signed out'
                WHEN b.DeviceID IS NOT NULL THEN 'Device blocked'
                WHEN s.ExpiresAtUtc <= SYSUTCDATETIME() THEN 'Expired'
                ELSE 'Active' END AS SessionState,
           CAST(CASE WHEN b.DeviceID IS NULL THEN 0 ELSE 1 END AS BIT) AS DeviceBlocked
    FROM dbo.MobileCode_AppSession s
    LEFT JOIN dbo.MobileCode_AppDeviceBlock b ON b.ProjectID = s.ProjectID AND b.DeviceID = s.DeviceID
    WHERE s.ProjectID = @ProjectID
      AND (@ActiveOnly = 0 OR (s.RevokedAtUtc IS NULL AND s.ExpiresAtUtc > SYSUTCDATETIME() AND b.DeviceID IS NULL))
      AND (@Search IS NULL OR s.UserID LIKE N'%' + @Search + N'%' OR s.DeviceID LIKE N'%' + @Search + N'%')
    ORDER BY s.LastSeenAtUtc DESC;
    SELECT DeviceID, Reason, BlockedAtUtc, u.UserName AS BlockedByName
    FROM dbo.MobileCode_AppDeviceBlock d LEFT JOIN dbo.MobileCode_User u ON u.UserID = d.BlockedBy
    WHERE d.ProjectID = @ProjectID ORDER BY BlockedAtUtc DESC;
END
GO

/* Blocks a device for the project and signs out its sessions; @Unblock = 1 removes the block. */
CREATE OR ALTER PROCEDURE MobileCode_AppDevice_Block_sp
    @ProjectID INT, @DeviceID NVARCHAR(128), @Reason NVARCHAR(200) = NULL, @Unblock BIT = 0, @ChangedBy INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF NULLIF(LTRIM(RTRIM(@DeviceID)), N'') IS NULL THROW 50400, 'Choose the device.', 1;
    BEGIN TRANSACTION;
    IF @Unblock = 1
        DELETE dbo.MobileCode_AppDeviceBlock WHERE ProjectID = @ProjectID AND DeviceID = @DeviceID;
    ELSE
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_AppDeviceBlock WHERE ProjectID = @ProjectID AND DeviceID = @DeviceID)
            INSERT dbo.MobileCode_AppDeviceBlock (ProjectID, DeviceID, Reason, BlockedBy) VALUES (@ProjectID, @DeviceID, @Reason, @ChangedBy);
        UPDATE dbo.MobileCode_AppSession SET RevokedAtUtc = SYSUTCDATETIME(), RevokedReason = N'Device blocked', ApiTokenEncrypted = NULL
        WHERE ProjectID = @ProjectID AND DeviceID = @DeviceID AND RevokedAtUtc IS NULL;
    END;
    DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM MobileCode_User WHERE UserID = @ChangedBy);
    DECLARE @AuditEntity NVARCHAR(50) = LEFT(@DeviceID, 50);
    DECLARE @Action NVARCHAR(50) = CASE WHEN @Unblock = 1 THEN N'DeviceUnblock' ELSE N'DeviceBlock' END;
    EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'AppSessions', @ActionName = @Action,
         @UserName = @AuditUser, @EntityType = N'AppDevice', @EntityID = @AuditEntity, @ProjectID = @ProjectID;
    COMMIT TRANSACTION;
    SELECT CAST(1 AS BIT) AS Saved;
END
GO

/* ---------- Code changes of a Studio project ----------
   The Project Manager uploads the files changed by hand after download; only files that differ from the generated
   app are kept (decided by the Studio server). One current set per project: a new upload replaces it. */
CREATE OR ALTER PROCEDURE MobileCode_CodeChange_Save_sp
    @ProjectID INT, @UserID INT, @Note NVARCHAR(500) = NULL, @StoredFile NVARCHAR(300), @Checksum CHAR(64),
    @PackageChangesJson NVARCHAR(MAX) = NULL, @ComparedWith NVARCHAR(20), @FilesJson NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    IF NOT EXISTS (SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID = @ProjectID AND UserID = @UserID)
        THROW 50403, N'Only a Project Manager of this project can upload code changes.', 1;
    IF ISJSON(@FilesJson) <> 1 THROW 50400, N'Invalid file list.', 1;
    DECLARE @Files TABLE (FilePath NVARCHAR(400) NOT NULL PRIMARY KEY, ChangeType NVARCHAR(10) NOT NULL,
                          BaseSha256 CHAR(64) NULL, NewSha256 CHAR(64) NOT NULL, SizeBytes INT NOT NULL);
    INSERT INTO @Files (FilePath, ChangeType, BaseSha256, NewSha256, SizeBytes)
    SELECT FilePath, ChangeType, BaseSha256, NewSha256, SizeBytes
    FROM OPENJSON(@FilesJson) WITH (FilePath NVARCHAR(400) '$.path', ChangeType NVARCHAR(10) '$.changeType',
                                     BaseSha256 CHAR(64) '$.baseSha256', NewSha256 CHAR(64) '$.newSha256', SizeBytes INT '$.sizeBytes');
    IF NOT EXISTS (SELECT 1 FROM @Files) AND NULLIF(@PackageChangesJson, N'[]') IS NULL
        THROW 50400, N'No changed files: the upload is the same as the Studio app.', 1;
    BEGIN TRAN;
    UPDATE dbo.MobileCode_ProjectCodeChangeSet SET IsCurrent = 0, EndedBy = @UserID, EndedAtUtc = SYSUTCDATETIME()
    WHERE ProjectID = @ProjectID AND IsCurrent = 1;
    INSERT INTO dbo.MobileCode_ProjectCodeChangeSet (ProjectID, Note, StoredFile, Checksum, FileCount, PackageChangesJson, ComparedWith, UploadedBy)
    VALUES (@ProjectID, NULLIF(LTRIM(RTRIM(@Note)), N''), @StoredFile, @Checksum, (SELECT COUNT(*) FROM @Files),
            NULLIF(@PackageChangesJson, N'[]'), @ComparedWith, @UserID);
    DECLARE @SetID INT = CONVERT(INT, SCOPE_IDENTITY());
    INSERT INTO dbo.MobileCode_ProjectCodeChangeFile (CodeChangeSetID, FilePath, ChangeType, BaseSha256, NewSha256, SizeBytes)
    SELECT @SetID, FilePath, ChangeType, BaseSha256, NewSha256, SizeBytes FROM @Files;
    COMMIT;
    SELECT @SetID AS CodeChangeSetID;
END
GO

/* A project's current code changes (@CodeChangeSetID NULL), or one set of it (a build request's).
   Recordset 1: the set (no row: none). Recordset 2: its files. */
CREATE OR ALTER PROCEDURE MobileCode_CodeChange_Get_sp
    @ProjectID INT, @CodeChangeSetID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @SetID INT = (SELECT CodeChangeSetID FROM dbo.MobileCode_ProjectCodeChangeSet
                          WHERE ProjectID = @ProjectID AND (CodeChangeSetID = @CodeChangeSetID OR (@CodeChangeSetID IS NULL AND IsCurrent = 1)));
    SELECT s.CodeChangeSetID, s.ProjectID, s.Note, s.StoredFile, s.Checksum, s.FileCount, s.PackageChangesJson, s.ComparedWith,
           s.IsCurrent, s.UploadedBy, u.DisplayName AS UploadedByName, s.UploadedAtUtc, s.EndedAtUtc
    FROM dbo.MobileCode_ProjectCodeChangeSet s
    JOIN dbo.MobileCode_User u ON u.UserID = s.UploadedBy
    WHERE s.CodeChangeSetID = @SetID;
    SELECT f.FilePath, f.ChangeType, f.BaseSha256, f.NewSha256, f.SizeBytes, f.ResolvedBy, r.DisplayName AS ResolvedByName, f.ResolvedAtUtc
    FROM dbo.MobileCode_ProjectCodeChangeFile f
    LEFT JOIN dbo.MobileCode_User r ON r.UserID = f.ResolvedBy
    WHERE f.CodeChangeSetID = @SetID
    ORDER BY f.FilePath;
END
GO

/* Removes the project's code changes: later builds use the generated app only. Earlier build requests keep theirs. */
CREATE OR ALTER PROCEDURE MobileCode_CodeChange_Remove_sp
    @ProjectID INT, @UserID INT
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID = @ProjectID AND UserID = @UserID)
        THROW 50403, N'Only a Project Manager of this project can remove code changes.', 1;
    UPDATE dbo.MobileCode_ProjectCodeChangeSet SET IsCurrent = 0, EndedBy = @UserID, EndedAtUtc = SYSUTCDATETIME()
    WHERE ProjectID = @ProjectID AND IsCurrent = 1;
    IF @@ROWCOUNT = 0 THROW 50404, N'This project has no code changes.', 1;
END
GO

/* "Keep my version" after a conflict: the changed file is now based on the Studio's current file (@BaseSha256,
   NULL when the Studio no longer generates it), so the build uses it again. */
CREATE OR ALTER PROCEDURE MobileCode_CodeChange_Resolve_sp
    @ProjectID INT, @UserID INT, @FilePath NVARCHAR(400), @BaseSha256 CHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM MobileCode_ProjectManager WHERE ProjectID = @ProjectID AND UserID = @UserID)
        THROW 50403, N'Only a Project Manager of this project can resolve code changes.', 1;
    UPDATE f SET BaseSha256 = @BaseSha256, ResolvedBy = @UserID, ResolvedAtUtc = SYSUTCDATETIME()
    FROM dbo.MobileCode_ProjectCodeChangeFile f
    JOIN dbo.MobileCode_ProjectCodeChangeSet s ON s.CodeChangeSetID = f.CodeChangeSetID
    WHERE s.ProjectID = @ProjectID AND s.IsCurrent = 1 AND f.FilePath = @FilePath;
    IF @@ROWCOUNT = 0 THROW 50404, N'That file is not in the project''s code changes.', 1;
END
GO

/* App call capture settings of a project (App Monitor). No row: Full capture off, no extra sensitive fields. */
CREATE OR ALTER PROCEDURE MobileCode_ProjectLogSetting_Get_sp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT p.ProjectID,
           CASE WHEN s.FullCaptureUntilUtc > SYSUTCDATETIME() THEN s.FullCaptureUntilUtc END AS FullCaptureUntilUtc,
           CASE WHEN s.FullCaptureUntilUtc > SYSUTCDATETIME() THEN s.FullCaptureAppUser END AS FullCaptureAppUser,
           u.UserName AS FullCaptureByName, s.SensitiveFieldsJson, s.UpdatedAtUtc
    FROM dbo.MobileCode_Project p
    LEFT JOIN dbo.MobileCode_ProjectLogSetting s ON s.ProjectID = p.ProjectID
    LEFT JOIN dbo.MobileCode_User u ON u.UserID = s.FullCaptureBy
    WHERE p.ProjectID = @ProjectID AND p.IsDeleted = 0;
END
GO

/* Change the capture settings. @Action: StartFull (@Minutes 1..1440, optional @AppUser), StopFull, SetFields
   (@SensitiveFieldsJson). Every change is audited. */
CREATE OR ALTER PROCEDURE MobileCode_ProjectLogSetting_Save_sp
    @ProjectID INT, @Action NVARCHAR(20), @Minutes INT = NULL, @AppUser NVARCHAR(128) = NULL,
    @SensitiveFieldsJson NVARCHAR(2000) = NULL, @UpdatedBy INT, @CorrelationID NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;
    IF @Action NOT IN (N'StartFull', N'StopFull', N'SetFields')
        THROW 50400, N'Unknown capture setting change.', 1;
    IF @Action = N'StartFull' AND (@Minutes IS NULL OR @Minutes < 1 OR @Minutes > 1440)
        THROW 50400, N'Full capture runs for 1 minute to 24 hours.', 1;
    IF @Action = N'SetFields' AND @SensitiveFieldsJson IS NOT NULL AND ISJSON(@SensitiveFieldsJson) = 0
        THROW 50400, N'Sensitive fields must be a JSON list of names.', 1;
    SET @AppUser = NULLIF(LTRIM(RTRIM(@AppUser)), N'');

    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_ProjectLogSetting WHERE ProjectID = @ProjectID)
        INSERT INTO dbo.MobileCode_ProjectLogSetting (ProjectID, UpdatedBy) VALUES (@ProjectID, @UpdatedBy);

    UPDATE dbo.MobileCode_ProjectLogSetting
    SET FullCaptureUntilUtc = CASE @Action WHEN N'StartFull' THEN DATEADD(MINUTE, @Minutes, SYSUTCDATETIME())
                                           WHEN N'StopFull' THEN NULL ELSE FullCaptureUntilUtc END,
        FullCaptureAppUser  = CASE @Action WHEN N'StartFull' THEN @AppUser
                                           WHEN N'StopFull' THEN NULL ELSE FullCaptureAppUser END,
        FullCaptureBy       = CASE @Action WHEN N'StartFull' THEN @UpdatedBy
                                           WHEN N'StopFull' THEN NULL ELSE FullCaptureBy END,
        SensitiveFieldsJson = CASE WHEN @Action = N'SetFields' THEN @SensitiveFieldsJson ELSE SensitiveFieldsJson END,
        UpdatedBy = @UpdatedBy, UpdatedAtUtc = SYSUTCDATETIME()
    WHERE ProjectID = @ProjectID;

    DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM dbo.MobileCode_User WHERE UserID = @UpdatedBy);
    DECLARE @Details NVARCHAR(4000) = CASE @Action
        WHEN N'StartFull' THEN CONCAT(N'{"minutes":', @Minutes, N',"appUser":', CASE WHEN @AppUser IS NULL THEN N'null' ELSE CONCAT(N'"', STRING_ESCAPE(@AppUser, 'json'), N'"') END, N'}')
        WHEN N'SetFields' THEN CONCAT(N'{"sensitiveFields":', COALESCE(@SensitiveFieldsJson, N'[]'), N'}')
        ELSE NULL END;
    EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'AppMonitor', @ActionName = @Action, @UserName = @AuditUser,
         @CorrelationID = @CorrelationID, @EntityType = N'Project', @EntityID = @ProjectID, @ProjectID = @ProjectID,
         @Details = @Details;

    EXEC MobileCode_ProjectLogSetting_Get_sp @ProjectID = @ProjectID;
END
GO

/* Plugins a project has turned on or off (Data > Plugins). Plugins without a row are off. */
CREATE OR ALTER PROCEDURE MobileCode_ProjectPlugin_List_sp
    @ProjectID INT
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;
    SELECT pp.PluginKey, pp.IsEnabled, pp.SettingsJson, pp.UpdatedAtUtc, u.UserName AS UpdatedByName
    FROM dbo.MobileCode_ProjectPlugin pp
    LEFT JOIN dbo.MobileCode_User u ON u.UserID = pp.UpdatedBy
    WHERE pp.ProjectID = @ProjectID
    ORDER BY pp.PluginKey;
END
GO

/* Turns a plugin on or off for a project and saves its settings (JSON object). The server checks the key against the
   Studio's plugin list and the settings against the plugin's fields; this procedure checks the shape. Audited. */
CREATE OR ALTER PROCEDURE MobileCode_ProjectPlugin_Save_sp
    @ProjectID INT, @PluginKey NVARCHAR(40), @IsEnabled BIT, @SettingsJson NVARCHAR(4000) = NULL,
    @UpdatedBy INT, @CorrelationID NVARCHAR(64) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT EXISTS (SELECT 1 FROM dbo.MobileCode_Project WHERE ProjectID = @ProjectID AND IsDeleted = 0)
        THROW 50404, N'Project not found.', 1;
    IF @PluginKey IS NULL OR @PluginKey NOT LIKE N'[a-z]%' OR @PluginKey LIKE N'%[^a-zA-Z0-9]%' OR LEN(@PluginKey) < 2
        THROW 50400, N'Unknown plugin.', 1;
    IF @IsEnabled IS NULL THROW 50400, N'Choose on or off.', 1;
    IF @SettingsJson IS NOT NULL AND (ISJSON(@SettingsJson) = 0 OR LEFT(LTRIM(@SettingsJson), 1) <> N'{')
        THROW 50400, N'Plugin settings must be a JSON object.', 1;

    UPDATE dbo.MobileCode_ProjectPlugin
    SET IsEnabled = @IsEnabled, SettingsJson = @SettingsJson, UpdatedBy = @UpdatedBy, UpdatedAtUtc = SYSUTCDATETIME()
    WHERE ProjectID = @ProjectID AND PluginKey = @PluginKey;
    IF @@ROWCOUNT = 0
        INSERT INTO dbo.MobileCode_ProjectPlugin (ProjectID, PluginKey, IsEnabled, SettingsJson, UpdatedBy)
        VALUES (@ProjectID, @PluginKey, @IsEnabled, @SettingsJson, @UpdatedBy);

    DECLARE @AuditUser NVARCHAR(100) = (SELECT UserName FROM dbo.MobileCode_User WHERE UserID = @UpdatedBy);
    DECLARE @Details NVARCHAR(4000) = CONCAT(N'{"plugin":"', STRING_ESCAPE(@PluginKey, 'json'), N'","enabled":', CASE WHEN @IsEnabled = 1 THEN N'true' ELSE N'false' END, N'}');
    EXEC MobileCode_AuditLog_Insertsp @ModuleName = N'Plugins', @ActionName = N'Save', @UserName = @AuditUser,
         @CorrelationID = @CorrelationID, @EntityType = N'Project', @EntityID = @ProjectID, @ProjectID = @ProjectID,
         @Details = @Details;

    EXEC MobileCode_ProjectPlugin_List_sp @ProjectID = @ProjectID;
END
GO
