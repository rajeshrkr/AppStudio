-- RNLCS V9 CONSOLIDATED BASE: 01_MobileCode_Base_Tables.sql
-- Review database-specific dependencies and apply in a staging environment first.


-- SOURCE: database/tables/001_MobileCode_Tables.sql
/* =====================================================================
   React Native Low-Code Studio - Phase 1 metadata tables
   Rules: 01 (MobileCode_ naming), 10 (INT IDENTITY ProjectID/ScreenID)
   All tables: primary key + audit columns.
   Idempotent: creates objects only when missing.
   ===================================================================== */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/* ---------- MobileCode_User (interim Studio login, see PROJECT_STATUS D-01) ---------- */
IF OBJECT_ID(N'MobileCode_User', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_User
    (
        UserID        INT IDENTITY(1,1) NOT NULL,
        UserName      NVARCHAR(100)  NOT NULL,
        DisplayName   NVARCHAR(150)  NOT NULL,
        PasswordHash  NVARCHAR(255)  NOT NULL,
        RoleName      NVARCHAR(50)   NOT NULL CONSTRAINT DF_MobileCode_User_RoleName DEFAULT (N'Developer'),
        IsActive      BIT            NOT NULL CONSTRAINT DF_MobileCode_User_IsActive DEFAULT (1),
        LastLoginDate DATETIME2(3)   NULL,
        CreatedBy     NVARCHAR(100)  NOT NULL,
        CreatedDate   DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_User_CreatedDate DEFAULT (SYSUTCDATETIME()),
        UpdatedBy     NVARCHAR(100)  NULL,
        UpdatedDate   DATETIME2(3)   NULL,
        CONSTRAINT PK_MobileCode_User PRIMARY KEY CLUSTERED (UserID),
        CONSTRAINT CK_MobileCode_User_RoleName CHECK (RoleName IN (N'Developer', N'Project Manager', N'Admin'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_User_UserName ON MobileCode_User (UserName);
END
GO

/* ---------- MobileCode_Project ---------- */
IF OBJECT_ID(N'MobileCode_Project', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_Project
    (
        ProjectID      INT IDENTITY(1,1) NOT NULL,
        ProjectName    NVARCHAR(150)  NOT NULL,
        Description    NVARCHAR(1000) NULL,
        CurrentVersion NVARCHAR(20)   NOT NULL CONSTRAINT DF_MobileCode_Project_CurrentVersion DEFAULT (N'0.1.0'),
        Status         NVARCHAR(20)   NOT NULL CONSTRAINT DF_MobileCode_Project_Status DEFAULT (N'Draft'),
        IsDeleted      BIT            NOT NULL CONSTRAINT DF_MobileCode_Project_IsDeleted DEFAULT (0),
        CreatedBy      NVARCHAR(100)  NOT NULL,
        CreatedDate    DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_Project_CreatedDate DEFAULT (SYSUTCDATETIME()),
        UpdatedBy      NVARCHAR(100)  NULL,
        UpdatedDate    DATETIME2(3)   NULL,
        RowVer         ROWVERSION     NOT NULL,
        CONSTRAINT PK_MobileCode_Project PRIMARY KEY CLUSTERED (ProjectID),
        CONSTRAINT CK_MobileCode_Project_Status CHECK (Status IN (N'Draft', N'Active', N'Inactive'))
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_Project_ProjectName
        ON MobileCode_Project (ProjectName) WHERE IsDeleted = 0;
    CREATE NONCLUSTERED INDEX IX_MobileCode_Project_Status
        ON MobileCode_Project (Status, IsDeleted);
END
GO

/* ---------- MobileCode_ProjectVersion ---------- */
IF OBJECT_ID(N'MobileCode_ProjectVersion', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_ProjectVersion
    (
        ProjectVersionID INT IDENTITY(1,1) NOT NULL,
        ProjectID        INT            NOT NULL,
        VersionNumber    NVARCHAR(20)   NOT NULL,
        ReleaseNotes     NVARCHAR(1000) NULL,
        CreatedBy        NVARCHAR(100)  NOT NULL,
        CreatedDate      DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_ProjectVersion_CreatedDate DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MobileCode_ProjectVersion PRIMARY KEY CLUSTERED (ProjectVersionID),
        CONSTRAINT FK_MobileCode_ProjectVersion_Project FOREIGN KEY (ProjectID) REFERENCES MobileCode_Project (ProjectID)
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_ProjectVersion_Project_Version
        ON MobileCode_ProjectVersion (ProjectID, VersionNumber);
END
GO

/* ---------- MobileCode_Screen ---------- */
IF OBJECT_ID(N'MobileCode_Screen', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_Screen
    (
        ScreenID     INT IDENTITY(1,1) NOT NULL,
        ProjectID    INT            NOT NULL,
        ScreenName   NVARCHAR(150)  NOT NULL,
        Description  NVARCHAR(1000) NULL,
        ScreenType   NVARCHAR(30)   NOT NULL CONSTRAINT DF_MobileCode_Screen_ScreenType DEFAULT (N'Screen'),
        Status       NVARCHAR(20)   NOT NULL CONSTRAINT DF_MobileCode_Screen_Status DEFAULT (N'Draft'),
        DesignJson   NVARCHAR(MAX)  NULL,   -- reserved for Phase 2 visual designer
        IsDeleted    BIT            NOT NULL CONSTRAINT DF_MobileCode_Screen_IsDeleted DEFAULT (0),
        CreatedBy    NVARCHAR(100)  NOT NULL,
        CreatedDate  DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_Screen_CreatedDate DEFAULT (SYSUTCDATETIME()),
        UpdatedBy    NVARCHAR(100)  NULL,
        UpdatedDate  DATETIME2(3)   NULL,
        RowVer       ROWVERSION     NOT NULL,
        CONSTRAINT PK_MobileCode_Screen PRIMARY KEY CLUSTERED (ScreenID),
        CONSTRAINT FK_MobileCode_Screen_Project FOREIGN KEY (ProjectID) REFERENCES MobileCode_Project (ProjectID),
        CONSTRAINT CK_MobileCode_Screen_Status CHECK (Status IN (N'Draft', N'Active', N'Inactive')),
        CONSTRAINT CK_MobileCode_Screen_ScreenType CHECK (ScreenType IN (N'Screen', N'AnimatedLanding')),
        CONSTRAINT CK_MobileCode_Screen_DesignJson CHECK (DesignJson IS NULL OR ISJSON(DesignJson) = 1)
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_Screen_Project_ScreenName
        ON MobileCode_Screen (ProjectID, ScreenName) WHERE IsDeleted = 0;
    CREATE NONCLUSTERED INDEX IX_MobileCode_Screen_ProjectID
        ON MobileCode_Screen (ProjectID, IsDeleted);
END
GO

/* ---------- MobileCode_AuditLog (Rule 07) ---------- */
IF OBJECT_ID(N'MobileCode_AuditLog', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_AuditLog
    (
        AuditID       BIGINT IDENTITY(1,1) NOT NULL,
        CorrelationID NVARCHAR(64)   NULL,
        UserName      NVARCHAR(100)  NULL,
        ModuleName    NVARCHAR(50)   NOT NULL,
        ActionName    NVARCHAR(50)   NOT NULL,
        EntityType    NVARCHAR(50)   NULL,
        EntityID      NVARCHAR(50)   NULL,
        ProjectID     INT            NULL,
        Outcome       NVARCHAR(20)   NOT NULL CONSTRAINT DF_MobileCode_AuditLog_Outcome DEFAULT (N'Success'),
        Details       NVARCHAR(4000) NULL,
        ClientIP      NVARCHAR(64)   NULL,
        CreatedDate   DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_AuditLog_CreatedDate DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MobileCode_AuditLog PRIMARY KEY CLUSTERED (AuditID),
        CONSTRAINT CK_MobileCode_AuditLog_Outcome CHECK (Outcome IN (N'Success', N'Failure', N'Denied'))
    );
    CREATE NONCLUSTERED INDEX IX_MobileCode_AuditLog_CreatedDate ON MobileCode_AuditLog (CreatedDate DESC);
    CREATE NONCLUSTERED INDEX IX_MobileCode_AuditLog_ProjectID ON MobileCode_AuditLog (ProjectID, CreatedDate DESC);
END
GO

GO


-- SOURCE: database/tables/002_MobileCode_Phase2A.sql
/* =====================================================================
   Phase 2A - screen design versions (FR-SCR-003) and project app settings (FR-SET-003)
   Idempotent: adds objects/columns only when missing.
   ===================================================================== */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

/* ---------- Project app settings ---------- */
IF COL_LENGTH(N'MobileCode_Project', N'AppDisplayName') IS NULL
    ALTER TABLE MobileCode_Project ADD AppDisplayName NVARCHAR(100) NULL;
GO
IF COL_LENGTH(N'MobileCode_Project', N'ExpoSlug') IS NULL
    ALTER TABLE MobileCode_Project ADD ExpoSlug NVARCHAR(100) NULL;
GO
IF COL_LENGTH(N'MobileCode_Project', N'AndroidPackage') IS NULL
    ALTER TABLE MobileCode_Project ADD AndroidPackage NVARCHAR(150) NULL;
GO
IF COL_LENGTH(N'MobileCode_Project', N'ApiBaseUrlDev') IS NULL
    ALTER TABLE MobileCode_Project ADD ApiBaseUrlDev NVARCHAR(400) NULL;
GO
IF COL_LENGTH(N'MobileCode_Project', N'ApiBaseUrlTest') IS NULL
    ALTER TABLE MobileCode_Project ADD ApiBaseUrlTest NVARCHAR(400) NULL;
GO
IF COL_LENGTH(N'MobileCode_Project', N'ThemePrimaryColor') IS NULL
    ALTER TABLE MobileCode_Project ADD ThemePrimaryColor NVARCHAR(7) NULL;
GO

/* ---------- Current design version pointer on screen ---------- */
IF COL_LENGTH(N'MobileCode_Screen', N'CurrentDesignVersionNo') IS NULL
    ALTER TABLE MobileCode_Screen ADD CurrentDesignVersionNo INT NULL;
GO

/* ---------- MobileCode_ScreenDesignVersion (immutable history) ---------- */
IF OBJECT_ID(N'MobileCode_ScreenDesignVersion', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_ScreenDesignVersion
    (
        ScreenDesignVersionID INT IDENTITY(1,1) NOT NULL,
        ScreenID              INT            NOT NULL,
        VersionNo             INT            NOT NULL,
        SchemaVersion         NVARCHAR(10)   NOT NULL,
        DesignJson            NVARCHAR(MAX)  NOT NULL,
        Comment               NVARCHAR(500)  NULL,
        CreatedBy             NVARCHAR(100)  NOT NULL,
        CreatedDate           DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_ScreenDesignVersion_CreatedDate DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MobileCode_ScreenDesignVersion PRIMARY KEY CLUSTERED (ScreenDesignVersionID),
        CONSTRAINT FK_MobileCode_ScreenDesignVersion_Screen FOREIGN KEY (ScreenID) REFERENCES MobileCode_Screen (ScreenID),
        CONSTRAINT CK_MobileCode_ScreenDesignVersion_DesignJson CHECK (ISJSON(DesignJson) = 1)
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_ScreenDesignVersion_Screen_Version
        ON MobileCode_ScreenDesignVersion (ScreenID, VersionNo);
END
GO

GO


-- SOURCE: database/tables/003_MobileCode_Phase2B.sql
/* =====================================================================
   Phase 2B - project version snapshot (FR-SCR-004)
   A project version records each screen's design version, name and status, and the app settings,
   so exporting that version later reproduces the same source (FR-GEN-001).
   Idempotent.
   ===================================================================== */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH(N'MobileCode_ProjectVersion', N'SettingsJson') IS NULL
    ALTER TABLE MobileCode_ProjectVersion ADD SettingsJson NVARCHAR(MAX) NULL;
GO

IF OBJECT_ID(N'MobileCode_ProjectVersionScreen', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_ProjectVersionScreen
    (
        ProjectVersionScreenID INT IDENTITY(1,1) NOT NULL,
        ProjectVersionID       INT            NOT NULL,
        ScreenID               INT            NOT NULL,
        ScreenName             NVARCHAR(150)  NOT NULL,
        ScreenStatus           NVARCHAR(20)   NOT NULL,
        DesignVersionNo        INT            NULL,
        CreatedDate            DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_ProjectVersionScreen_CreatedDate DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MobileCode_ProjectVersionScreen PRIMARY KEY CLUSTERED (ProjectVersionScreenID),
        CONSTRAINT FK_MobileCode_ProjectVersionScreen_ProjectVersion FOREIGN KEY (ProjectVersionID) REFERENCES MobileCode_ProjectVersion (ProjectVersionID),
        CONSTRAINT FK_MobileCode_ProjectVersionScreen_Screen FOREIGN KEY (ScreenID) REFERENCES MobileCode_Screen (ScreenID)
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_ProjectVersionScreen_Version_Screen
        ON MobileCode_ProjectVersionScreen (ProjectVersionID, ScreenID);
END
GO

GO


-- SOURCE: database/tables/004_MobileCode_Phase3.sql
/* =====================================================================
   Phase 3 - gateway operation registry (FR-BND-006, OD-01) and stored field lists (FR-BND-004)
   - MobileCode_GatewayOperation: exactly the FR-BND-006 fields (OD-01) plus the standard
     audit / soft-delete / concurrency columns. OperationID is INT IDENTITY (OD-09).
   - MobileCode_GatewayOperationSchema: discovery output - procedure parameters and result-set fields.
     Discovery never registers anything (FR-BND-006); this table only describes registered operations.
   Idempotent.
   ===================================================================== */
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'MobileCode_GatewayOperation', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_GatewayOperation
    (
        OperationID    INT IDENTITY(1,1) NOT NULL,
        OperationKey   NVARCHAR(100)  NOT NULL,   -- operation identifier used by designs and apps, e.g. workorders.list
        ProcedureName  NVARCHAR(261)  NOT NULL,   -- schema.procedure in the environment's business database
        Environment    NVARCHAR(20)   NOT NULL,
        AccessType     NVARCHAR(10)   NOT NULL,   -- read/write classification
        RiskLevel      NVARCHAR(20)   NOT NULL CONSTRAINT DF_MobileCode_GatewayOperation_RiskLevel DEFAULT (N'Unclassified'),
        AllowedRoles   NVARCHAR(200)  NOT NULL,   -- comma list: Developer, Administrator, Anonymous
        TimeoutSeconds INT            NOT NULL CONSTRAINT DF_MobileCode_GatewayOperation_TimeoutSeconds DEFAULT (30),
        IsDeleted      BIT            NOT NULL CONSTRAINT DF_MobileCode_GatewayOperation_IsDeleted DEFAULT (0),
        CreatedBy      NVARCHAR(100)  NOT NULL,
        CreatedDate    DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_GatewayOperation_CreatedDate DEFAULT (SYSUTCDATETIME()),
        UpdatedBy      NVARCHAR(100)  NULL,
        UpdatedDate    DATETIME2(3)   NULL,
        RowVer         ROWVERSION     NOT NULL,
        CONSTRAINT PK_MobileCode_GatewayOperation PRIMARY KEY CLUSTERED (OperationID),
        CONSTRAINT CK_MobileCode_GatewayOperation_Environment CHECK (Environment IN (N'Development', N'Testing')),
        CONSTRAINT CK_MobileCode_GatewayOperation_AccessType CHECK (AccessType IN (N'Read', N'Write')),
        CONSTRAINT CK_MobileCode_GatewayOperation_RiskLevel CHECK (RiskLevel IN (N'Low', N'Medium', N'High', N'Unclassified')),
        CONSTRAINT CK_MobileCode_GatewayOperation_TimeoutSeconds CHECK (TimeoutSeconds BETWEEN 1 AND 30)
    );
    CREATE UNIQUE NONCLUSTERED INDEX IX_MobileCode_GatewayOperation_Key_Environment
        ON MobileCode_GatewayOperation (OperationKey, Environment) WHERE IsDeleted = 0;
END
GO

IF OBJECT_ID(N'MobileCode_GatewayOperationSchema', N'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_GatewayOperationSchema
    (
        OperationID    INT            NOT NULL,
        ParametersJson NVARCHAR(MAX)  NOT NULL,   -- [{ name, type, maxLength, isOutput, isNullable }]
        ResultSetsJson NVARCHAR(MAX)  NULL,       -- [{ index, fields: [{ name, type, isJson, jsonPaths[] }] }]
        SchemaSource   NVARCHAR(20)   NULL,       -- Discovered | Manual
        UpdatedBy      NVARCHAR(100)  NOT NULL,
        UpdatedDate    DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_GatewayOperationSchema_UpdatedDate DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT PK_MobileCode_GatewayOperationSchema PRIMARY KEY CLUSTERED (OperationID),
        CONSTRAINT FK_MobileCode_GatewayOperationSchema_Operation FOREIGN KEY (OperationID) REFERENCES MobileCode_GatewayOperation (OperationID),
        CONSTRAINT CK_MobileCode_GatewayOperationSchema_Source CHECK (SchemaSource IS NULL OR SchemaSource IN (N'Discovered', N'Manual')),
        CONSTRAINT CK_MobileCode_GatewayOperationSchema_ParametersJson CHECK (ISJSON(ParametersJson) = 1),
        CONSTRAINT CK_MobileCode_GatewayOperationSchema_ResultSetsJson CHECK (ResultSetsJson IS NULL OR ISJSON(ResultSetsJson) = 1)
    );
END
GO

GO


-- SOURCE: database/tables/005_MobileCode_Roles.sql
SET NOCOUNT ON;
IF OBJECT_ID(N'MobileCode_ProjectManager',N'U') IS NULL
 CREATE TABLE MobileCode_ProjectManager(ProjectID INT NOT NULL REFERENCES MobileCode_Project(ProjectID),UserID INT NOT NULL REFERENCES MobileCode_User(UserID),AssignedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),PRIMARY KEY(ProjectID,UserID));
IF OBJECT_ID(N'MobileCode_ProjectDeveloper',N'U') IS NULL
 CREATE TABLE MobileCode_ProjectDeveloper(ProjectID INT NOT NULL REFERENCES MobileCode_Project(ProjectID),UserID INT NOT NULL REFERENCES MobileCode_User(UserID),AssignedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),PRIMARY KEY(ProjectID,UserID));
IF OBJECT_ID(N'MobileCode_ScreenDeveloper',N'U') IS NULL
 CREATE TABLE MobileCode_ScreenDeveloper(ScreenID INT NOT NULL REFERENCES MobileCode_Screen(ScreenID),UserID INT NOT NULL REFERENCES MobileCode_User(UserID),AssignedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),PRIMARY KEY(ScreenID,UserID));
IF OBJECT_ID(N'MobileCode_BuildRequest',N'U') IS NULL
 CREATE TABLE MobileCode_BuildRequest(BuildRequestID INT IDENTITY(1,1) PRIMARY KEY,ProjectID INT NOT NULL REFERENCES MobileCode_Project(ProjectID),RequestedBy INT NOT NULL REFERENCES MobileCode_User(UserID),Remarks NVARCHAR(1000) NULL,Status NVARCHAR(20) NOT NULL DEFAULT N'Pending',RequestedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),ReviewedBy INT NULL REFERENCES MobileCode_User(UserID),ReviewedDate DATETIME2 NULL,ReviewRemarks NVARCHAR(1000) NULL,CONSTRAINT CK_MobileCode_BuildRequest_Status CHECK(Status IN(N'Pending',N'Approved',N'Rejected',N'Building',N'Completed',N'Failed')));
IF OBJECT_ID(N'MobileCode_BuildAttempt',N'U') IS NULL
 CREATE TABLE MobileCode_BuildAttempt(AttemptID INT IDENTITY(1,1) PRIMARY KEY,BuildRequestID INT NOT NULL REFERENCES MobileCode_BuildRequest(BuildRequestID),AttemptNumber INT NOT NULL,StartedBy INT NOT NULL REFERENCES MobileCode_User(UserID),StartedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),FinishedDate DATETIME2 NULL,Status NVARCHAR(20) NOT NULL,CONSTRAINT UQ_MobileCode_BuildAttempt_RequestNumber UNIQUE(BuildRequestID,AttemptNumber));
-- Upgrade existing roles safely, preserving users and credentials.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name=N'CK_MobileCode_User_RoleName')
 ALTER TABLE MobileCode_User DROP CONSTRAINT CK_MobileCode_User_RoleName;
UPDATE MobileCode_User SET RoleName=N'Admin' WHERE RoleName=N'Administrator';
ALTER TABLE MobileCode_User ADD CONSTRAINT CK_MobileCode_User_RoleName CHECK(RoleName IN(N'Admin',N'Project Manager',N'Developer'));
GO

GO


-- SOURCE: database/tables/006_MobileCode_ComponentLibrary.sql
IF OBJECT_ID('MobileCode_MasterComponent','U') IS NULL
BEGIN
 CREATE TABLE MobileCode_MasterComponent (
  ComponentID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  ComponentKey NVARCHAR(80) NOT NULL UNIQUE,
  DisplayName NVARCHAR(120) NOT NULL,
  SourceType NVARCHAR(20) NOT NULL,
  PackageName NVARCHAR(150) NULL,
  PackageVersion NVARCHAR(60) NULL,
  AdapterKey NVARCHAR(80) NOT NULL,
  DefinitionJson NVARCHAR(MAX) NOT NULL,
  PublishStatus NVARCHAR(20) NOT NULL DEFAULT 'Draft',
  CreatedBy INT NOT NULL,
  UpdatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_MobileCode_ComponentStatus CHECK (PublishStatus IN ('Draft','Published')),
  CONSTRAINT CK_MobileCode_ComponentSource CHECK (SourceType IN ('BuiltIn','ThirdParty'))
 );
END;

-- V6: immutable published component lineage. Each revision is a separate ComponentID.
IF COL_LENGTH('MobileCode_MasterComponent','PreviousComponentID') IS NULL
 ALTER TABLE MobileCode_MasterComponent ADD PreviousComponentID INT NULL;
IF COL_LENGTH('MobileCode_MasterComponent','VersionNumber') IS NULL
 ALTER TABLE MobileCode_MasterComponent ADD VersionNumber INT NOT NULL CONSTRAINT DF_MobileCode_ComponentVersion DEFAULT(1);
GO

GO


-- SOURCE: database/tables/007_MobileCode_ComponentRequest.sql
IF OBJECT_ID(N'MobileCode_ComponentRequest',N'U') IS NULL
BEGIN
 CREATE TABLE MobileCode_ComponentRequest (
  ComponentRequestID INT IDENTITY(1,1) PRIMARY KEY,
  ProjectID INT NOT NULL REFERENCES MobileCode_Project(ProjectID),
  RequestedBy INT NOT NULL REFERENCES MobileCode_User(UserID),
  ComponentName NVARCHAR(120) NOT NULL,
  Purpose NVARCHAR(1000) NOT NULL,
  Requirements NVARCHAR(MAX) NOT NULL,
  ThirdPartyPackage NVARCHAR(150) NULL,
  Status NVARCHAR(20) NOT NULL DEFAULT N'Pending',
  AdminRemarks NVARCHAR(1000) NULL,
  ReviewedBy INT NULL REFERENCES MobileCode_User(UserID),
  ComponentID INT NULL REFERENCES MobileCode_MasterComponent(ComponentID),
  RequestedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  ReviewedAt DATETIME2 NULL,
  CONSTRAINT CK_MobileCode_ComponentRequest_Status CHECK(Status IN(N'Pending',N'Approved',N'Rejected'))
 );
 CREATE INDEX IX_MobileCode_ComponentRequest_Project ON MobileCode_ComponentRequest(ProjectID,RequestedAt DESC);
END;

GO


-- SOURCE: database/tables/008_MobileCode_ComponentLibraryReleases.sql
-- Increment 38: immutable component-library snapshots and project pins.
IF OBJECT_ID('dbo.MobileCode_ComponentLibraryRelease','U') IS NULL
 CREATE TABLE dbo.MobileCode_ComponentLibraryRelease(
  ReleaseID INT IDENTITY(1,1) PRIMARY KEY,
  VersionLabel NVARCHAR(40) NOT NULL UNIQUE,
  ReleaseNotes NVARCHAR(1000) NULL,
  PublishedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  PublishedBy INT NOT NULL
 );
GO
IF OBJECT_ID('dbo.MobileCode_ComponentLibraryReleaseItem','U') IS NULL
 CREATE TABLE dbo.MobileCode_ComponentLibraryReleaseItem(
  ReleaseID INT NOT NULL REFERENCES dbo.MobileCode_ComponentLibraryRelease(ReleaseID),
  ComponentID INT NOT NULL REFERENCES dbo.MobileCode_MasterComponent(ComponentID),
  DefinitionJson NVARCHAR(MAX) NOT NULL,
  PRIMARY KEY(ReleaseID,ComponentID)
 );
GO
IF OBJECT_ID('dbo.MobileCode_ProjectComponentRelease','U') IS NULL
 CREATE TABLE dbo.MobileCode_ProjectComponentRelease(
  ProjectID INT NOT NULL PRIMARY KEY,
  ReleaseID INT NOT NULL REFERENCES dbo.MobileCode_ComponentLibraryRelease(ReleaseID),
  AssignedBy INT NOT NULL,
  AssignedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
 );
GO
IF OBJECT_ID('dbo.MobileCode_ProjectComponentReleaseHistory','U') IS NULL
 CREATE TABLE dbo.MobileCode_ProjectComponentReleaseHistory(
  HistoryID BIGINT IDENTITY(1,1) PRIMARY KEY,
  ProjectID INT NOT NULL,
  FromReleaseID INT NULL,
  ToReleaseID INT NOT NULL,
  ChangedBy INT NOT NULL,
  ChangedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
 );
GO

GO


-- SOURCE: database/tables/210_MobileCode_ProjectSqlObjectMap.sql
IF OBJECT_ID('MobileCode_ProjectSqlObjectMap','U') IS NULL
BEGIN
 CREATE TABLE MobileCode_ProjectSqlObjectMap (
  MapID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  ProjectID INT NOT NULL,
  OperationID INT NOT NULL,
  DataSourceName NVARCHAR(100) NOT NULL,
  IsActive BIT NOT NULL CONSTRAINT DF_MobileCode_ProjectSqlMap_Active DEFAULT(1),
  CreatedBy INT NOT NULL,
  CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_MobileCode_ProjectSqlMap_Created DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_MobileCode_ProjectSqlMap_Operation UNIQUE(ProjectID,OperationID),
  CONSTRAINT UQ_MobileCode_ProjectSqlMap_Name UNIQUE(ProjectID,DataSourceName)
 );
END;

GO


-- SOURCE: database/tables/220_MobileCode_ProjectSqlConnection.sql
IF OBJECT_ID('MobileCode_ProjectSqlConnection','U') IS NULL
CREATE TABLE MobileCode_ProjectSqlConnection (
 ConnectionID INT IDENTITY(1,1) PRIMARY KEY,
 ProjectID INT NOT NULL,
 DataSourceName NVARCHAR(100) NOT NULL,
 ServerName NVARCHAR(255) NOT NULL,
 PortNumber INT NOT NULL DEFAULT 1433,
 DatabaseName NVARCHAR(128) NOT NULL,
 LoginName NVARCHAR(128) NOT NULL,
 PasswordEncrypted NVARCHAR(MAX) NOT NULL,
 EncryptConnection BIT NOT NULL DEFAULT 1,
 TrustServerCertificate BIT NOT NULL DEFAULT 0,
 IsActive BIT NOT NULL DEFAULT 1,
 CreatedBy INT NOT NULL,
 CreatedOn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT UQ_MobileCode_ProjectSqlConnection UNIQUE(ProjectID,DataSourceName)
);

GO


-- SOURCE: database/tables/230_MobileCode_ProjectApiEndpoint.sql
-- Idempotent project-level production API URL extension.
IF COL_LENGTH(N'MobileCode_Project', N'ApiBaseUrlProd') IS NULL
    ALTER TABLE MobileCode_Project ADD ApiBaseUrlProd NVARCHAR(400) NULL;
GO

GO


-- SOURCE: database/tables/240_MobileCode_ProjectSqlObjectMapConnection.sql
-- V9 Increment 4: a project SQL object mapping names the project SQL connection it runs on.
-- NULL = legacy GATEWAY_<ENV>_DB_* database (existing mappings keep working). Idempotent.
IF COL_LENGTH(N'MobileCode_ProjectSqlObjectMap', N'ConnectionID') IS NULL
    ALTER TABLE MobileCode_ProjectSqlObjectMap ADD ConnectionID INT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_MobileCode_ProjectSqlObjectMap_Connection')
    ALTER TABLE MobileCode_ProjectSqlObjectMap ADD CONSTRAINT FK_MobileCode_ProjectSqlObjectMap_Connection
        FOREIGN KEY (ConnectionID) REFERENCES MobileCode_ProjectSqlConnection (ConnectionID);
GO

GO


-- SOURCE: database/tables/250_MobileCode_AnimatedLanding.sql
IF COL_LENGTH('MobileCode_Screen','IsAppStartScreen') IS NULL ALTER TABLE MobileCode_Screen ADD IsAppStartScreen BIT NOT NULL CONSTRAINT DF_MobileCode_Start DEFAULT(0);
GO
IF COL_LENGTH('MobileCode_Screen','LandingConfigJson') IS NULL ALTER TABLE MobileCode_Screen ADD LandingConfigJson NVARCHAR(MAX) NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE name='UX_MobileCode_OneStartScreen' AND object_id=OBJECT_ID('MobileCode_Screen')) CREATE UNIQUE INDEX UX_MobileCode_OneStartScreen ON MobileCode_Screen(ProjectID) WHERE IsAppStartScreen=1 AND IsDeleted=0;
GO
-- 2026-10-30: the original CHECK (tables/001) allowed only 'Screen', so AnimatedLanding screens could not be saved.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_MobileCode_Screen_ScreenType' AND parent_object_id = OBJECT_ID(N'MobileCode_Screen')
           AND definition NOT LIKE N'%AnimatedLanding%')
    ALTER TABLE MobileCode_Screen DROP CONSTRAINT CK_MobileCode_Screen_ScreenType;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_MobileCode_Screen_ScreenType' AND parent_object_id = OBJECT_ID(N'MobileCode_Screen'))
    ALTER TABLE MobileCode_Screen ADD CONSTRAINT CK_MobileCode_Screen_ScreenType CHECK (ScreenType IN (N'Screen', N'AnimatedLanding'));
GO

GO


-- SOURCE: database/tables/260_MobileCode_ProjectIcon.sql
-- Project-specific icon metadata. No admin approval is required.
IF OBJECT_ID('MobileCode_ProjectIcon', 'U') IS NULL
BEGIN
    CREATE TABLE MobileCode_ProjectIcon (
        ProjectIconID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        ProjectID INT NOT NULL,
        IconName NVARCHAR(100) NOT NULL,
        SourceType VARCHAR(20) NOT NULL,
        SourceLibrary NVARCHAR(80) NULL,
        SourceIconName NVARCHAR(120) NULL,
        AssetPath NVARCHAR(500) NULL,
        CreatedBy NVARCHAR(100) NOT NULL,
        CreatedOn DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
        IsActive BIT NOT NULL DEFAULT 1,
        CONSTRAINT CK_MobileCode_ProjectIcon_Source CHECK (SourceType IN ('library','svg','png')),
        CONSTRAINT UQ_MobileCode_ProjectIcon_Project_Name UNIQUE (ProjectID,IconName)
    );
    CREATE INDEX IX_MobileCode_ProjectIcon_Project ON MobileCode_ProjectIcon(ProjectID,IsActive);
END;
GO

GO


-- SOURCE: database/tables/270_MobileCode_AIConfig.sql
IF OBJECT_ID(N'dbo.MobileCode_AIConfig',N'U') IS NULL
BEGIN
 CREATE TABLE dbo.MobileCode_AIConfig (
 ConfigId INT NOT NULL CONSTRAINT PK_MobileCode_AIConfig PRIMARY KEY CHECK(ConfigId=1),
 Enabled BIT NOT NULL CONSTRAINT DF_MobileCode_AIConfig_Enabled DEFAULT(0),
 Provider VARCHAR(40) NOT NULL,
 ModelName NVARCHAR(100) NOT NULL,
 TimeoutMs INT NOT NULL,
 EncryptedApiKey NVARCHAR(MAX) NULL,
 UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_MobileCode_AIConfig_UpdatedAt DEFAULT SYSUTCDATETIME()
 );
END;

IF COL_LENGTH('dbo.MobileCode_AIConfig','ProjectManagerAIEnabled') IS NULL
 ALTER TABLE dbo.MobileCode_AIConfig ADD ProjectManagerAIEnabled BIT NOT NULL CONSTRAINT DF_MobileCode_AIConfig_PM DEFAULT(0);

GO


-- SOURCE: database/tables/271_MobileCode_ProjectAllowedProcedure.sql
-- Table DDL moved from sps/270_MobileCode_ProjectAllowedProcedure_sp.sql (idempotent).
-- Deploy on RNLCS metadata database. Use GO-aware SQL deployment tooling.
IF OBJECT_ID('MobileCode_ProjectAllowedProcedure','U') IS NULL
BEGIN
 CREATE TABLE MobileCode_ProjectAllowedProcedure (
  AllowedProcedureID INT IDENTITY(1,1) PRIMARY KEY,
  ProjectID INT NOT NULL,
  ConnectionID INT NOT NULL,
  SchemaName NVARCHAR(128) NOT NULL,
  ProcedureName NVARCHAR(128) NOT NULL,
  ChangedBy INT NOT NULL,
  ChangedOn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_MobileCode_ProjectAllowedProcedure UNIQUE(ProjectID,ConnectionID,SchemaName,ProcedureName)
 );
END
GO

GO


-- SOURCE: database/tables/280_MobileCode_ProjectPermission.sql
-- Table DDL moved from sps/280_MobileCode_ProjectPermission_sp.sql (idempotent).
-- Run against RNLCS metadata DB. All writes via stored procedures.
IF OBJECT_ID('MobileCode_ProjectPermission','U') IS NULL
BEGIN
 CREATE TABLE MobileCode_ProjectPermission (
  ProjectID INT NOT NULL PRIMARY KEY,
  SettingsJson NVARCHAR(MAX) NOT NULL,
  UpdatedBy INT NOT NULL,
  UpdatedOn DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_MobileCode_ProjectPermission_Json CHECK(ISJSON(SettingsJson)=1)
 );
END
GO

GO


-- SOURCE: database/tables/320_MobileCode_ScreenGroup.sql
-- Table DDL moved from sps/320_MobileCode_ScreenGroup_sp.sql (idempotent).
/* Increment 58: Developer Studio organization only; no runtime navigation changes. */
IF OBJECT_ID(N'dbo.MobileCode_ScreenGroup', N'U') IS NULL
BEGIN
 CREATE TABLE dbo.MobileCode_ScreenGroup(
  ScreenGroupID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  ProjectID INT NOT NULL REFERENCES dbo.MobileCode_Project(ProjectID),
  GroupName NVARCHAR(100) NOT NULL,
  DisplayOrder INT NOT NULL DEFAULT(0),
  CreatedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_MobileCode_ScreenGroup_Project_Name UNIQUE(ProjectID,GroupName),
  CONSTRAINT UQ_MobileCode_ScreenGroup_Project_ID UNIQUE(ProjectID,ScreenGroupID)
 );
END
GO
IF COL_LENGTH('dbo.MobileCode_ScreenGroup','ParentGroupID') IS NULL
 ALTER TABLE dbo.MobileCode_ScreenGroup ADD ParentGroupID INT NULL;
GO
IF NOT EXISTS(SELECT 1 FROM sys.foreign_keys WHERE name='FK_MobileCode_ScreenGroup_Parent')
 ALTER TABLE dbo.MobileCode_ScreenGroup ADD CONSTRAINT FK_MobileCode_ScreenGroup_Parent FOREIGN KEY(ProjectID,ParentGroupID) REFERENCES dbo.MobileCode_ScreenGroup(ProjectID,ScreenGroupID);
GO
IF COL_LENGTH('dbo.MobileCode_Screen','ScreenGroupID') IS NULL
 ALTER TABLE dbo.MobileCode_Screen ADD ScreenGroupID INT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name='FK_MobileCode_Screen_ScreenGroup')
 ALTER TABLE dbo.MobileCode_Screen ADD CONSTRAINT FK_MobileCode_Screen_ScreenGroup FOREIGN KEY (ProjectID,ScreenGroupID)
 REFERENCES dbo.MobileCode_ScreenGroup(ProjectID,ScreenGroupID);
GO

GO


-- SOURCE: database/tables/340_MobileCode_DevelopmentStatus.sql
/* RNLCS V9 development lifecycle. Separate from existing Draft/Active/Inactive flags. */
IF OBJECT_ID('MobileCode_DevelopmentStatusMaster','U') IS NULL
CREATE TABLE MobileCode_DevelopmentStatusMaster (
  Scope NVARCHAR(12) NOT NULL, StatusCode NVARCHAR(35) NOT NULL,
  StatusDescription NVARCHAR(100) NOT NULL, DisplayOrder INT NOT NULL,
  CONSTRAINT PK_MobileCode_DevelopmentStatusMaster PRIMARY KEY(Scope,StatusCode),
  CONSTRAINT CK_MobileCode_DevelopmentStatusMaster_Scope CHECK(Scope IN ('SCREEN','PROJECT')));
GO
IF OBJECT_ID('MobileCode_ScreenDevelopmentStatus','U') IS NULL
CREATE TABLE MobileCode_ScreenDevelopmentStatus (
 ScreenID INT NOT NULL PRIMARY KEY REFERENCES MobileCode_Screen(ScreenID),
 StatusCode NVARCHAR(35) NOT NULL DEFAULT 'ANALYSIS', Revision INT NOT NULL DEFAULT 0,
 UpdatedBy INT NULL REFERENCES MobileCode_User(UserID), UpdatedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME());
GO
IF OBJECT_ID('MobileCode_ProjectDevelopmentStatus','U') IS NULL
CREATE TABLE MobileCode_ProjectDevelopmentStatus (
 ProjectID INT NOT NULL PRIMARY KEY REFERENCES MobileCode_Project(ProjectID),
 StatusCode NVARCHAR(35) NOT NULL DEFAULT 'ANALYSIS', Revision INT NOT NULL DEFAULT 0,
 UpdatedBy INT NULL REFERENCES MobileCode_User(UserID), UpdatedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME());
GO
IF OBJECT_ID('MobileCode_DevelopmentStatusHistory','U') IS NULL
CREATE TABLE MobileCode_DevelopmentStatusHistory (
 HistoryID BIGINT IDENTITY(1,1) PRIMARY KEY, Scope NVARCHAR(12) NOT NULL,
 ProjectID INT NOT NULL REFERENCES MobileCode_Project(ProjectID),
 ScreenID INT NULL REFERENCES MobileCode_Screen(ScreenID),
 FromStatus NVARCHAR(35) NULL, ToStatus NVARCHAR(35) NOT NULL,
 Remarks NVARCHAR(1000) NOT NULL, ChangedBy INT NOT NULL REFERENCES MobileCode_User(UserID),
 ChangedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT CK_MobileCode_DevelopmentStatusHistory_Scope CHECK ((Scope='PROJECT' AND ScreenID IS NULL) OR (Scope='SCREEN' AND ScreenID IS NOT NULL)));
GO
IF OBJECT_ID('MobileCode_FunctionalTestResult','U') IS NULL
CREATE TABLE MobileCode_FunctionalTestResult (
 TestID BIGINT IDENTITY(1,1) PRIMARY KEY, ProjectID INT NOT NULL REFERENCES MobileCode_Project(ProjectID),
 ScreenID INT NOT NULL REFERENCES MobileCode_Screen(ScreenID), Result NVARCHAR(10) NOT NULL,
 Remarks NVARCHAR(1000) NOT NULL, TestedBy INT NOT NULL REFERENCES MobileCode_User(UserID),
 TestedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT CK_MobileCode_FunctionalTestResult_Result CHECK(Result IN ('PASS','FAIL')));
GO
MERGE MobileCode_DevelopmentStatusMaster AS t USING (VALUES
 ('SCREEN','ANALYSIS','Analysis',1),('SCREEN','DEVELOPMENT_STARTED','Development Started',2),
 ('SCREEN','DEVELOPMENT_COMPLETED','Development Completed',3),('SCREEN','FUNCTIONAL_TESTING','Functional Testing',4),
 ('SCREEN','SCREEN_COMPLETED','Screen Completed',5),
 ('PROJECT','ANALYSIS','Analysis',1),('PROJECT','DEVELOPMENT_STARTED','Development Started',2),
 ('PROJECT','DEVELOPMENT_COMPLETED','Development Completed',3),('PROJECT','FUNCTIONAL_TESTING','Functional Testing',4),
 ('PROJECT','APPLICATION_COMPLETED','Application Completed',5)
) AS s(Scope,StatusCode,StatusDescription,DisplayOrder)
ON t.Scope=s.Scope AND t.StatusCode=s.StatusCode
WHEN MATCHED THEN UPDATE SET StatusDescription=s.StatusDescription,DisplayOrder=s.DisplayOrder
WHEN NOT MATCHED THEN INSERT(Scope,StatusCode,StatusDescription,DisplayOrder) VALUES(s.Scope,s.StatusCode,s.StatusDescription,s.DisplayOrder);
GO

GO


-- Database-managed procedure testing allowlist
-- Studio DB only. Admin-managed allowlist for procedure test environments.
IF OBJECT_ID(N'MobileCode_AllowedTestDatabase', N'U') IS NULL
BEGIN
 CREATE TABLE MobileCode_AllowedTestDatabase (
  AllowedDatabaseID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
  DatabaseName NVARCHAR(128) NOT NULL UNIQUE,
  IsEnabled BIT NOT NULL DEFAULT 0,
  CreatedOn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
 );
END;
GO
-- No database is allowed automatically. Admin must explicitly enable each isolated test DB.

-- Project-scoped REST API definitions. No credentials stored in endpoint rows.
IF OBJECT_ID(N'MobileCode_ProjectApiEndpoint',N'U') IS NULL
BEGIN
 CREATE TABLE MobileCode_ProjectApiEndpoint (
  EndpointID INT IDENTITY(1,1) PRIMARY KEY,
  ProjectID INT NOT NULL,
  EndpointName NVARCHAR(100) NOT NULL,
  BaseUrl NVARCHAR(500) NOT NULL,
  HttpMethod VARCHAR(6) NOT NULL,
  RelativePath NVARCHAR(500) NOT NULL,
  TimeoutSeconds INT NOT NULL DEFAULT 30,
  IsActive BIT NOT NULL DEFAULT 1,
  CreatedBy INT NOT NULL,
  CreatedOn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT UQ_MobileCode_ProjectApiEndpoint UNIQUE(ProjectID,EndpointName),
  CONSTRAINT CK_MobileCode_ProjectApiEndpoint_Method CHECK(HttpMethod IN ('GET','POST','PUT','PATCH','DELETE')),
  CONSTRAINT CK_MobileCode_ProjectApiEndpoint_Timeout CHECK(TimeoutSeconds BETWEEN 1 AND 60)
 );
END;
GO


-- Credentials are encrypted by the backend before storage; never returned by listing APIs.
IF OBJECT_ID(N'MobileCode_ProjectApiCredential',N'U') IS NULL
BEGIN
 CREATE TABLE MobileCode_ProjectApiCredential (
  EndpointID INT NOT NULL PRIMARY KEY REFERENCES MobileCode_ProjectApiEndpoint(EndpointID),
  AuthType VARCHAR(12) NOT NULL,
  HeaderName VARCHAR(64) NULL,
  UsernameEncrypted NVARCHAR(MAX) NULL,
  SecretEncrypted NVARCHAR(MAX) NOT NULL,
  UpdatedBy INT NOT NULL,
  UpdatedOn DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
  CONSTRAINT CK_MobileCode_ProjectApiCredential_Type CHECK(AuthType IN ('Bearer','ApiKey','Basic'))
 );
END;
GO


-- Central application environment and diagnostics metadata (all three environments share Studio DB).
IF OBJECT_ID(N'dbo.MobileCode_AppEnvironment',N'U') IS NULL
CREATE TABLE dbo.MobileCode_AppEnvironment(
 EnvironmentID INT IDENTITY(1,1) PRIMARY KEY, ProjectID INT NOT NULL,
 EnvironmentCode VARCHAR(12) NOT NULL CHECK(EnvironmentCode IN ('Development','Simulation','Live')),
 DisplayName NVARCHAR(100) NOT NULL, IsActive BIT NOT NULL DEFAULT 1,
 UpdatedBy INT NOT NULL, UpdatedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT UQ_MobileCode_AppEnvironment UNIQUE(ProjectID,EnvironmentCode));
GO
-- Monitoring tables follow the MobileCode_<Name> standard (no second underscore) and keep numeric / text keys.
-- Databases created with the earlier names (MobileCode_Mon_LogPolicy, MobileCode_Mon_LogPolicyAudit,
-- MobileCode_Mon_Event with a GUID-typed EventID) are brought up to date here, keeping their data.
IF OBJECT_ID(N'dbo.MobileCode_Mon_LogPolicy',N'U') IS NOT NULL AND OBJECT_ID(N'dbo.MobileCode_MonLogPolicy',N'U') IS NULL
 EXEC sp_rename N'dbo.MobileCode_Mon_LogPolicy', N'MobileCode_MonLogPolicy';
IF OBJECT_ID(N'dbo.MobileCode_Mon_LogPolicyAudit',N'U') IS NOT NULL AND OBJECT_ID(N'dbo.MobileCode_MonLogPolicyAudit',N'U') IS NULL
 EXEC sp_rename N'dbo.MobileCode_Mon_LogPolicyAudit', N'MobileCode_MonLogPolicyAudit';
IF OBJECT_ID(N'dbo.MobileCode_Mon_Event',N'U') IS NOT NULL AND OBJECT_ID(N'dbo.MobileCode_MonEvent',N'U') IS NULL
 EXEC sp_rename N'dbo.MobileCode_Mon_Event', N'MobileCode_MonEvent';
IF EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MobileCode_MonEvent') AND name=N'IX_MobileCode_Mon_Event_ProjectEnvTime')
 EXEC sp_rename N'dbo.MobileCode_MonEvent.IX_MobileCode_Mon_Event_ProjectEnvTime', N'IX_MobileCode_MonEvent_ProjectEnvTime', N'INDEX';
IF EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MobileCode_MonEvent') AND name=N'IX_MobileCode_Mon_Event_Trace')
 EXEC sp_rename N'dbo.MobileCode_MonEvent.IX_MobileCode_Mon_Event_Trace', N'IX_MobileCode_MonEvent_Trace', N'INDEX';
GO
-- EventID: the event's own ID sent by the Studio / app (36-character text). system_type_id 36 = the GUID type of older installs.
IF EXISTS(SELECT 1 FROM sys.columns WHERE object_id=OBJECT_ID(N'dbo.MobileCode_MonEvent') AND name=N'EventID' AND system_type_id=36)
BEGIN
 DECLARE @EventPk SYSNAME=(SELECT name FROM sys.key_constraints WHERE parent_object_id=OBJECT_ID(N'dbo.MobileCode_MonEvent') AND type='PK');
 DECLARE @DropPk NVARCHAR(400)=N'ALTER TABLE dbo.MobileCode_MonEvent DROP CONSTRAINT '+QUOTENAME(@EventPk);
 IF @EventPk IS NOT NULL EXEC(@DropPk);
 EXEC(N'ALTER TABLE dbo.MobileCode_MonEvent ALTER COLUMN EventID CHAR(36) NOT NULL');
 EXEC(N'UPDATE dbo.MobileCode_MonEvent SET EventID=UPPER(EventID)');
 EXEC(N'ALTER TABLE dbo.MobileCode_MonEvent ADD CONSTRAINT PK_MobileCode_MonEvent PRIMARY KEY(EventID)');
END
GO
-- Administrator-controlled monitoring policy; independent of environment name.
IF OBJECT_ID(N'dbo.MobileCode_MonLogPolicy',N'U') IS NULL
CREATE TABLE dbo.MobileCode_MonLogPolicy(
 ProjectID INT NOT NULL, EnvironmentCode VARCHAR(12) NOT NULL,
 LogMode VARCHAR(12) NOT NULL CONSTRAINT DF_MobileCode_MonLogPolicy_Mode DEFAULT 'Production',
 PreviousMode VARCHAR(12) NULL, ExpiresOn DATETIME2(3) NULL,
 ChangeReason NVARCHAR(500) NULL, UpdatedBy INT NOT NULL,
 UpdatedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT PK_MobileCode_MonLogPolicy PRIMARY KEY(ProjectID,EnvironmentCode),
 CONSTRAINT CK_MobileCode_MonLogPolicy_Env CHECK(EnvironmentCode IN ('Development','Simulation','Live')),
 CONSTRAINT CK_MobileCode_MonLogPolicy_Mode CHECK(LogMode IN ('Deep','Standard','Production')),
 CONSTRAINT CK_MobileCode_MonLogPolicy_Previous CHECK(PreviousMode IS NULL OR PreviousMode IN ('Deep','Standard','Production')));
GO
IF OBJECT_ID(N'dbo.MobileCode_MonLogPolicyAudit',N'U') IS NULL
CREATE TABLE dbo.MobileCode_MonLogPolicyAudit(
 AuditID BIGINT IDENTITY(1,1) PRIMARY KEY, ProjectID INT NOT NULL, EnvironmentCode VARCHAR(12) NOT NULL,
 OldMode VARCHAR(12) NULL, NewMode VARCHAR(12) NOT NULL,
 ExpiresOn DATETIME2(3) NULL, ChangeReason NVARCHAR(500) NULL,
 ChangedBy INT NOT NULL, ChangedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME());
GO
IF OBJECT_ID(N'dbo.MobileCode_MonEvent',N'U') IS NULL
CREATE TABLE dbo.MobileCode_MonEvent(
 EventID CHAR(36) NOT NULL CONSTRAINT PK_MobileCode_MonEvent PRIMARY KEY, ProjectID INT NOT NULL,  -- the event's own ID (text), sent by the Studio / app
 EnvironmentCode VARCHAR(12) NOT NULL CHECK(EnvironmentCode IN ('Development','Simulation','Live')),
 SourceType VARCHAR(12) NOT NULL CHECK(SourceType IN ('Studio','App','Gateway')),
 EventType NVARCHAR(60) NOT NULL, Severity VARCHAR(12) NOT NULL,
 SessionID NVARCHAR(80) NULL, TraceID NVARCHAR(80) NULL,
 ScreenID INT NULL, ActionID NVARCHAR(80) NULL, UserID INT NULL,
 BuildID NVARCHAR(80) NULL, AppVersion NVARCHAR(40) NULL,
 DurationMs INT NULL, HttpStatus SMALLINT NULL, ErrorCode NVARCHAR(80) NULL,
 ResourceType NVARCHAR(30) NULL, ResourceValue FLOAT NULL, ResourceUnit NVARCHAR(20) NULL,
 OccurredOn DATETIME2(3) NOT NULL, ReceivedOn DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT CK_MobileCode_MonEvent_Severity CHECK(Severity IN ('Info','Warning','Error','Critical')));
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MobileCode_MonEvent') AND name='IX_MobileCode_MonEvent_ProjectEnvTime')
 CREATE INDEX IX_MobileCode_MonEvent_ProjectEnvTime ON dbo.MobileCode_MonEvent(ProjectID,EnvironmentCode,OccurredOn DESC) INCLUDE(SourceType,Severity,DurationMs,EventType);
GO
IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MobileCode_MonEvent') AND name='IX_MobileCode_MonEvent_Trace')
 CREATE INDEX IX_MobileCode_MonEvent_Trace ON dbo.MobileCode_MonEvent(TraceID,OccurredOn) WHERE TraceID IS NOT NULL;
GO


-- Project resource storage: logical path is relative to the server-managed resource root.
IF OBJECT_ID('dbo.MobileCode_ProjectResourceSettings','U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectResourceSettings(
 ProjectID INT NOT NULL PRIMARY KEY REFERENCES dbo.MobileCode_Project(ProjectID),
 ResourcePath NVARCHAR(180) NOT NULL,
 UpdatedBy NVARCHAR(100) NULL,
 UpdatedAt DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME()
);
IF OBJECT_ID('dbo.MobileCode_ProjectResource','U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectResource(
 ResourceID INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
 ProjectID INT NOT NULL REFERENCES dbo.MobileCode_Project(ProjectID),
 ResourceName NVARCHAR(120) NOT NULL,
 Category NVARCHAR(30) NOT NULL,
 FileName NVARCHAR(120) NOT NULL,
 ContentType NVARCHAR(40) NOT NULL,
 FileSize BIGINT NOT NULL,
 IsActive BIT NOT NULL DEFAULT 1,
 CreatedBy NVARCHAR(100) NULL,
 CreatedAt DATETIME2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
 CONSTRAINT UQ_MobileCode_ProjectResource_File UNIQUE(ProjectID,FileName)
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name=N'IX_MobileCode_ProjectResource_Project' AND object_id=OBJECT_ID(N'dbo.MobileCode_ProjectResource'))
    CREATE INDEX IX_MobileCode_ProjectResource_Project ON dbo.MobileCode_ProjectResource(ProjectID,IsActive);
-- Assets: every upload is stored as WebP in a fixed size per category (icon 192 x 192; animated images as animated
-- WebP, Lottie animations as JSON). ResourceKey is the name
-- developers and the generated app use (e.g. icon_home -> assets/resources/icon_home.webp).
IF COL_LENGTH(N'dbo.MobileCode_ProjectResource', N'ResourceKey') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectResource ADD ResourceKey NVARCHAR(60) NULL;
IF COL_LENGTH(N'dbo.MobileCode_ProjectResource', N'Width') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectResource ADD Width INT NULL, Height INT NULL;
IF COL_LENGTH(N'dbo.MobileCode_ProjectResource', N'UpdatedAt') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectResource ADD UpdatedAt DATETIME2(3) NULL, UpdatedBy NVARCHAR(100) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name=N'UX_MobileCode_ProjectResource_Key' AND object_id=OBJECT_ID(N'dbo.MobileCode_ProjectResource'))
    CREATE UNIQUE INDEX UX_MobileCode_ProjectResource_Key ON dbo.MobileCode_ProjectResource(ProjectID,ResourceKey) WHERE IsActive=1 AND ResourceKey IS NOT NULL;
GO


-- Expo EAS integration (additive)
IF OBJECT_ID('dbo.MobileCode_ExpoSettings','U') IS NULL
CREATE TABLE dbo.MobileCode_ExpoSettings(SettingID int NOT NULL PRIMARY KEY CHECK(SettingID=1),AccountName nvarchar(100) NOT NULL,TokenCipher nvarchar(max) NOT NULL,UpdatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
IF OBJECT_ID('dbo.MobileCode_ExpoBuild','U') IS NULL
CREATE TABLE dbo.MobileCode_ExpoBuild(AttemptID int NOT NULL PRIMARY KEY,BuildRequestID int NOT NULL,Status nvarchar(30) NOT NULL,EasBuildID nvarchar(100) NULL,ArtifactURL nvarchar(2000) NULL,ErrorMessage nvarchar(2000) NULL,CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),UpdatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME());
GO
/* Increment 93: live build monitoring. Status (Studio): Preparing -> Queued -> Building -> Completed / Failed / Cancelled.
   EasStatus is Expo's own (NEW, IN_QUEUE, IN_PROGRESS, FINISHED, ERRORED, CANCELED); Phase is the current build step. */
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','ProfileName') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD ProfileName nvarchar(40) NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','EasStatus') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD EasStatus nvarchar(30) NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','Phase') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD Phase nvarchar(120) NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','QueuePosition') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD QueuePosition int NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','WaitSeconds') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD WaitSeconds int NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','LogsURL') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD LogsURL nvarchar(2000) NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','LogTail') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD LogTail nvarchar(4000) NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','ExpoProject') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD ExpoProject nvarchar(200) NULL;
IF COL_LENGTH('dbo.MobileCode_ExpoBuild','LastCheckedAt') IS NULL ALTER TABLE dbo.MobileCode_ExpoBuild ADD LastCheckedAt datetime2 NULL;
GO

/* ---------- External apps (Increment 95): Expo apps developed outside the Studio, built to an APK by the Studio ----------
   An app is registered by the Admin and owned by its Project Managers; each uploaded ZIP is a version (the file itself is
   kept in a server folder, not here). A build request points to a Studio project OR to an external app version. */
IF OBJECT_ID(N'dbo.MobileCode_ExternalApp', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ExternalApp (
    ExternalAppID   INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_ExternalApp PRIMARY KEY,
    AppName         NVARCHAR(120) NOT NULL,
    AndroidPackage  NVARCHAR(200) NOT NULL CONSTRAINT UQ_MobileCode_ExternalApp_Package UNIQUE,
    Description     NVARCHAR(500) NULL,
    IsActive        BIT NOT NULL CONSTRAINT DF_MobileCode_ExternalApp_IsActive DEFAULT (1),
    CreatedBy       INT NOT NULL CONSTRAINT FK_MobileCode_ExternalApp_CreatedBy REFERENCES dbo.MobileCode_User(UserID),
    CreatedAt       DATETIME2 NOT NULL CONSTRAINT DF_MobileCode_ExternalApp_CreatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt       DATETIME2 NULL);
GO
IF OBJECT_ID(N'dbo.MobileCode_ExternalAppManager', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ExternalAppManager (
    ExternalAppID INT NOT NULL CONSTRAINT FK_MobileCode_ExternalAppManager_App REFERENCES dbo.MobileCode_ExternalApp(ExternalAppID),
    UserID        INT NOT NULL CONSTRAINT FK_MobileCode_ExternalAppManager_User REFERENCES dbo.MobileCode_User(UserID),
    AssignedAt    DATETIME2 NOT NULL CONSTRAINT DF_MobileCode_ExternalAppManager_At DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_MobileCode_ExternalAppManager PRIMARY KEY (ExternalAppID, UserID));
GO
IF OBJECT_ID(N'dbo.MobileCode_ExternalAppVersion', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ExternalAppVersion (
    ExternalAppVersionID INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_ExternalAppVersion PRIMARY KEY,
    ExternalAppID   INT NOT NULL CONSTRAINT FK_MobileCode_ExternalAppVersion_App REFERENCES dbo.MobileCode_ExternalApp(ExternalAppID),
    VersionLabel    NVARCHAR(40) NOT NULL,
    Notes           NVARCHAR(1000) NULL,
    FileName        NVARCHAR(260) NOT NULL,
    SizeBytes       BIGINT NOT NULL,
    Checksum        CHAR(64) NOT NULL,                 -- SHA-256 of the stored ZIP
    TestedLocally   BIT NOT NULL,                      -- the uploader confirmed: tested with Expo on a phone / emulator
    Status          NVARCHAR(20) NOT NULL CONSTRAINT CK_MobileCode_ExternalAppVersion_Status CHECK (Status IN (N'Ready', N'Rejected')),
    CheckResultJson NVARCHAR(MAX) NULL,                -- what the upload check found (problems, removed folders, notes)
    AppConfigName   NVARCHAR(120) NULL,                -- from the app config
    AppVersion      NVARCHAR(40) NULL,
    ExpoOwner       NVARCHAR(100) NULL,                -- existing Expo project link, kept for the builds
    ExpoProjectID   NVARCHAR(100) NULL,
    PackageManager  NVARCHAR(10) NULL,                 -- npm / yarn (from the lockfile)
    EasProfilesJson NVARCHAR(2000) NULL,               -- eas.json build profiles: [{ name, apk }]
    UploadedBy      INT NOT NULL CONSTRAINT FK_MobileCode_ExternalAppVersion_User REFERENCES dbo.MobileCode_User(UserID),
    UploadedAt      DATETIME2 NOT NULL CONSTRAINT DF_MobileCode_ExternalAppVersion_At DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_MobileCode_ExternalAppVersion_Label UNIQUE (ExternalAppID, VersionLabel));
GO
-- Build requests: a Studio project or an external app version (exactly one).
IF COL_LENGTH('dbo.MobileCode_BuildRequest', 'ExternalAppVersionID') IS NULL
    ALTER TABLE dbo.MobileCode_BuildRequest ADD ExternalAppVersionID INT NULL
        CONSTRAINT FK_MobileCode_BuildRequest_ExternalAppVersion REFERENCES dbo.MobileCode_ExternalAppVersion(ExternalAppVersionID);
GO
IF COL_LENGTH('dbo.MobileCode_BuildRequest', 'EasProfile') IS NULL
    ALTER TABLE dbo.MobileCode_BuildRequest ADD EasProfile NVARCHAR(60) NULL;   -- external app: eas.json profile chosen
GO
-- ProjectID becomes optional. Its foreign key was created without a name: find it, drop it, change the column, add it back named.
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.MobileCode_BuildRequest'), 'ProjectID', 'AllowsNull') = 0
BEGIN
    DECLARE @fk SYSNAME = (SELECT TOP (1) fk.name FROM sys.foreign_keys fk
        JOIN sys.foreign_key_columns fc ON fc.constraint_object_id = fk.object_id
        WHERE fk.parent_object_id = OBJECT_ID(N'dbo.MobileCode_BuildRequest')
          AND fc.parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.MobileCode_BuildRequest'), 'ProjectID', 'ColumnId'));
    DECLARE @dropFk NVARCHAR(400) = N'ALTER TABLE dbo.MobileCode_BuildRequest DROP CONSTRAINT ' + QUOTENAME(@fk);
    IF @fk IS NOT NULL EXEC (@dropFk);
    ALTER TABLE dbo.MobileCode_BuildRequest ALTER COLUMN ProjectID INT NULL;
END
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fc ON fc.constraint_object_id = fk.object_id
               WHERE fk.parent_object_id = OBJECT_ID(N'dbo.MobileCode_BuildRequest')
                 AND fc.parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.MobileCode_BuildRequest'), 'ProjectID', 'ColumnId'))
    ALTER TABLE dbo.MobileCode_BuildRequest ADD CONSTRAINT FK_MobileCode_BuildRequest_Project FOREIGN KEY (ProjectID) REFERENCES dbo.MobileCode_Project(ProjectID);
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_MobileCode_BuildRequest_Source')
    ALTER TABLE dbo.MobileCode_BuildRequest ADD CONSTRAINT CK_MobileCode_BuildRequest_Source
        CHECK ((ProjectID IS NOT NULL AND ExternalAppVersionID IS NULL) OR (ProjectID IS NULL AND ExternalAppVersionID IS NOT NULL));
GO

/* ---------- Build variables (Increment 98) ----------
   Values a build needs that must not be in the app source, e.g. EXPO_PUBLIC_API_AUTH_TOKEN. Per Studio project or per
   external app. The value is encrypted by the backend (AES-256-GCM) and only added to the build on the Studio server. */
IF OBJECT_ID(N'dbo.MobileCode_BuildVariable', N'U') IS NULL
CREATE TABLE dbo.MobileCode_BuildVariable (
    BuildVariableID INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_BuildVariable PRIMARY KEY,
    ProjectID       INT            NULL CONSTRAINT FK_MobileCode_BuildVariable_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    ExternalAppID   INT            NULL CONSTRAINT FK_MobileCode_BuildVariable_ExternalApp REFERENCES dbo.MobileCode_ExternalApp(ExternalAppID),
    VarName         NVARCHAR(64)   NOT NULL,
    ValueEncrypted  NVARCHAR(MAX)  NOT NULL,
    UpdatedBy       INT            NOT NULL CONSTRAINT FK_MobileCode_BuildVariable_User REFERENCES dbo.MobileCode_User(UserID),
    UpdatedAt       DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_BuildVariable_Updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_MobileCode_BuildVariable_Owner CHECK ((ProjectID IS NOT NULL AND ExternalAppID IS NULL) OR (ProjectID IS NULL AND ExternalAppID IS NOT NULL))
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_MobileCode_BuildVariable_Project' AND object_id = OBJECT_ID(N'dbo.MobileCode_BuildVariable'))
    CREATE UNIQUE INDEX UX_MobileCode_BuildVariable_Project ON dbo.MobileCode_BuildVariable (ProjectID, VarName) WHERE ProjectID IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_MobileCode_BuildVariable_ExternalApp' AND object_id = OBJECT_ID(N'dbo.MobileCode_BuildVariable'))
    CREATE UNIQUE INDEX UX_MobileCode_BuildVariable_ExternalApp ON dbo.MobileCode_BuildVariable (ExternalAppID, VarName) WHERE ExternalAppID IS NOT NULL;
GO

/* ---------- Project execution mode (Direct SP / API Call / Generic API) ----------
   Also created by sql/06_MobileCode_ProjectExecutionMode.sql on older installs; this block creates it when missing
   and adds the Generic API contract and credential columns. Secrets are stored encrypted by the backend only. */
IF OBJECT_ID(N'dbo.MobileCode_ProjectExecutionMode', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectExecutionMode (
    ProjectID          INT           NOT NULL CONSTRAINT PK_MobileCode_ProjectExecutionMode PRIMARY KEY,
    ExecutionMode      VARCHAR(20)   NOT NULL CONSTRAINT DF_MobileCode_ExecutionMode DEFAULT ('DIRECT_SP'),
    GenericApiUrlDev   NVARCHAR(400) NULL,
    GenericApiUrlTest  NVARCHAR(400) NULL,
    GenericApiUrlProd  NVARCHAR(400) NULL,
    UpdatedBy          INT           NULL,
    UpdatedAtUtc       DATETIME2(3)  NOT NULL CONSTRAINT DF_MobileCode_ExecutionModeUpdated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_MobileCode_ExecutionMode CHECK (ExecutionMode IN ('DIRECT_SP','REST_API','GENERIC_API'))
);
GO
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'ContractJson') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD ContractJson NVARCHAR(MAX) NULL;      -- request / response mapping (no secrets)
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'AuthType') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD AuthType VARCHAR(12) NOT NULL
        CONSTRAINT DF_MobileCode_ExecutionMode_AuthType DEFAULT ('None')
        CONSTRAINT CK_MobileCode_ExecutionMode_AuthType CHECK (AuthType IN ('None','ApiKey','Bearer','Basic'));
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'AuthHeaderName') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD AuthHeaderName NVARCHAR(64) NULL;     -- API key header
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'UsernameEncrypted') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD UsernameEncrypted NVARCHAR(MAX) NULL; -- Basic sign-in user (encrypted)
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'SecretEncrypted') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD SecretEncrypted NVARCHAR(MAX) NULL;   -- key / token / password (encrypted)
-- How generated apps reach the Generic API: STUDIO = through the Studio server (gateway); DIRECT = the app calls the
-- Generic API itself (no middle server). DIRECT only with Generic API and no shared key (it would be inside the APK).
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'AppConnection') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD AppConnection VARCHAR(10) NOT NULL
        CONSTRAINT DF_MobileCode_ExecutionMode_AppConnection DEFAULT ('STUDIO')
        CONSTRAINT CK_MobileCode_ExecutionMode_AppConnection CHECK (AppConnection IN ('STUDIO','DIRECT'));
GO

/* ---------- App sign-in (Increment 90) ----------
   Real app users live on the company server (HRMS / ERP). The app's login procedure or API checks them; when it says
   "OK", the Studio server opens a session for that user and device and fills @UserID and @DeviceID in every later call.
   Only a SHA-256 hash of the session token is stored. */
IF OBJECT_ID(N'dbo.MobileCode_ProjectAppLogin', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectAppLogin (
    ProjectID          INT            NOT NULL CONSTRAINT PK_MobileCode_ProjectAppLogin PRIMARY KEY
                                      CONSTRAINT FK_MobileCode_ProjectAppLogin_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    IsEnabled          BIT            NOT NULL CONSTRAINT DF_MobileCode_ProjectAppLogin_Enabled DEFAULT (1),
    LoginOperationKey  NVARCHAR(300)  NOT NULL,      -- allowed procedure "connectionId:schema.procedure"
    UserIdColumn       NVARCHAR(128)  NOT NULL,      -- column of the login result that holds the user's ID
    SessionHours       INT            NOT NULL CONSTRAINT DF_MobileCode_ProjectAppLogin_Hours DEFAULT (8),
    UpdatedBy          INT            NULL,
    UpdatedAtUtc       DATETIME2(3)   NOT NULL CONSTRAINT DF_MobileCode_ProjectAppLogin_Updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_MobileCode_ProjectAppLogin_Hours CHECK (SessionHours BETWEEN 1 AND 720)
);
GO
IF OBJECT_ID(N'dbo.MobileCode_AppSession', N'U') IS NULL
CREATE TABLE dbo.MobileCode_AppSession (
    SessionID      BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_AppSession PRIMARY KEY,
    ProjectID      INT            NOT NULL CONSTRAINT FK_MobileCode_AppSession_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    TokenHash      BINARY(32)     NOT NULL,
    UserID         NVARCHAR(128)  NOT NULL,
    DeviceID       NVARCHAR(128)  NOT NULL,
    Platform       NVARCHAR(20)   NULL,
    DeviceName     NVARCHAR(100)  NULL,
    AppVersion     NVARCHAR(30)   NULL,
    Environment    NVARCHAR(20)   NOT NULL,
    CreatedAtUtc   DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_AppSession_Created DEFAULT SYSUTCDATETIME(),
    ExpiresAtUtc   DATETIME2(0)   NOT NULL,
    LastSeenAtUtc  DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_AppSession_LastSeen DEFAULT SYSUTCDATETIME(),
    RevokedAtUtc   DATETIME2(0)   NULL,
    RevokedReason  NVARCHAR(200)  NULL,
    CONSTRAINT UQ_MobileCode_AppSession_Token UNIQUE (TokenHash)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_MobileCode_AppSession_ProjectUser')
    CREATE INDEX IX_MobileCode_AppSession_ProjectUser ON dbo.MobileCode_AppSession (ProjectID, UserID, ExpiresAtUtc);
GO
/* ---------- Per-user Generic API token (Increment 96) ----------
   The company login returns each user's API token (from the company's user table), or a second procedure gets it.
   The Studio server keeps it encrypted with the user's session and sends it in a header (e.g. Authtoken) with every
   Generic API call of that user. The app never receives it. Identity parameter names are per project. */
IF COL_LENGTH(N'dbo.MobileCode_ProjectAppLogin', N'TokenColumn') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectAppLogin ADD TokenColumn NVARCHAR(128) NULL;        -- login result column with the user's API token
IF COL_LENGTH(N'dbo.MobileCode_ProjectAppLogin', N'TokenOperationKey') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectAppLogin ADD TokenOperationKey NVARCHAR(300) NULL;  -- allowed procedure that gets a token when login has none
IF COL_LENGTH(N'dbo.MobileCode_ProjectAppLogin', N'UserIdParameter') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectAppLogin ADD UserIdParameter NVARCHAR(128) NOT NULL
        CONSTRAINT DF_MobileCode_ProjectAppLogin_UserParam DEFAULT (N'UserID');            -- name the user ID is sent as
IF COL_LENGTH(N'dbo.MobileCode_ProjectAppLogin', N'DeviceIdParameter') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectAppLogin ADD DeviceIdParameter NVARCHAR(128) NOT NULL
        CONSTRAINT DF_MobileCode_ProjectAppLogin_DeviceParam DEFAULT (N'DeviceID');        -- '' = device ID not sent
IF COL_LENGTH(N'dbo.MobileCode_AppSession', N'ApiTokenEncrypted') IS NULL
    ALTER TABLE dbo.MobileCode_AppSession ADD ApiTokenEncrypted NVARCHAR(MAX) NULL;       -- user's API token (AES-256-GCM)
IF COL_LENGTH(N'dbo.MobileCode_ProjectExecutionMode', N'TestTokenEncrypted') IS NULL
    ALTER TABLE dbo.MobileCode_ProjectExecutionMode ADD TestTokenEncrypted NVARCHAR(MAX) NULL; -- test user's token for Preview / Test call (encrypted)
GO
IF OBJECT_ID(N'dbo.MobileCode_AppDeviceBlock', N'U') IS NULL
CREATE TABLE dbo.MobileCode_AppDeviceBlock (
    ProjectID      INT            NOT NULL CONSTRAINT FK_MobileCode_AppDeviceBlock_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    DeviceID       NVARCHAR(128)  NOT NULL,
    Reason         NVARCHAR(200)  NULL,
    BlockedBy      INT            NOT NULL,
    BlockedAtUtc   DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_AppDeviceBlock_At DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_MobileCode_AppDeviceBlock PRIMARY KEY (ProjectID, DeviceID)
);
GO
/* ---------- Code changes of a Studio project ----------
   The app is downloaded (Export Expo Project), changed by hand and tested with Expo; the Project Manager uploads the
   changed files. The Studio keeps only the files that differ from what it generated, and puts them on top of the
   generated app for every build (until removed or replaced). The files themselves are kept in a server folder
   (CODE_CHANGE_DIR), never in the database. A build request keeps the change set it was requested with, so the
   Admin approves exactly what is built. */
IF OBJECT_ID(N'dbo.MobileCode_ProjectCodeChangeSet', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectCodeChangeSet (
    CodeChangeSetID      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_ProjectCodeChangeSet PRIMARY KEY,
    ProjectID            INT            NOT NULL CONSTRAINT FK_MobileCode_ProjectCodeChangeSet_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    Note                 NVARCHAR(500)  NULL,
    StoredFile           NVARCHAR(300)  NOT NULL,   -- ZIP of the changed files, relative to CODE_CHANGE_DIR
    Checksum             CHAR(64)       NOT NULL,   -- SHA-256 of that ZIP (checked before every build)
    FileCount            INT            NOT NULL,
    PackageChangesJson   NVARCHAR(MAX)  NULL,       -- [{ name, from, to, section }] from the uploaded package.json
    ComparedWith         NVARCHAR(20)   NOT NULL,   -- 'Manifest' (the downloaded app) or 'Current' (no manifest in the upload)
    IsCurrent            BIT            NOT NULL CONSTRAINT DF_MobileCode_ProjectCodeChangeSet_Current DEFAULT (1),
    UploadedBy           INT            NOT NULL CONSTRAINT FK_MobileCode_ProjectCodeChangeSet_User REFERENCES dbo.MobileCode_User(UserID),
    UploadedAtUtc        DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_ProjectCodeChangeSet_At DEFAULT SYSUTCDATETIME(),
    EndedBy              INT            NULL,       -- removed or replaced by
    EndedAtUtc           DATETIME2(0)   NULL,
    CONSTRAINT CK_MobileCode_ProjectCodeChangeSet_Compared CHECK (ComparedWith IN (N'Manifest', N'Current'))
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_MobileCode_ProjectCodeChangeSet_Current')
    CREATE UNIQUE INDEX UX_MobileCode_ProjectCodeChangeSet_Current ON dbo.MobileCode_ProjectCodeChangeSet (ProjectID) WHERE IsCurrent = 1;
GO
IF OBJECT_ID(N'dbo.MobileCode_ProjectCodeChangeFile', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectCodeChangeFile (
    CodeChangeFileID     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCode_ProjectCodeChangeFile PRIMARY KEY,
    CodeChangeSetID      INT            NOT NULL CONSTRAINT FK_MobileCode_ProjectCodeChangeFile_Set REFERENCES dbo.MobileCode_ProjectCodeChangeSet(CodeChangeSetID),
    FilePath             NVARCHAR(400)  NOT NULL,   -- path in the app, e.g. screens/permits.logic.js
    ChangeType           NVARCHAR(10)   NOT NULL,   -- Added (the Studio does not generate it) or Changed
    BaseSha256           CHAR(64)       NULL,       -- the Studio's file the change was made on (NULL: none); a build
                                                    -- whose generated file differs from it is a conflict
    NewSha256            CHAR(64)       NOT NULL,
    SizeBytes            INT            NOT NULL,
    ResolvedBy           INT            NULL,       -- "Keep my version" after a conflict
    ResolvedAtUtc        DATETIME2(0)   NULL,
    CONSTRAINT CK_MobileCode_ProjectCodeChangeFile_Type CHECK (ChangeType IN (N'Added', N'Changed')),
    CONSTRAINT UQ_MobileCode_ProjectCodeChangeFile_Path UNIQUE (CodeChangeSetID, FilePath)
);
GO
IF COL_LENGTH(N'dbo.MobileCode_BuildRequest', N'CodeChangeSetID') IS NULL
    ALTER TABLE dbo.MobileCode_BuildRequest ADD CodeChangeSetID INT NULL
        CONSTRAINT FK_MobileCode_BuildRequest_CodeChangeSet REFERENCES dbo.MobileCode_ProjectCodeChangeSet(CodeChangeSetID);
GO
/* ---------- App call capture settings (App Monitor) ----------
   Request parameters of app calls are always kept (masked); results outside Development only while Full capture is on.
   SensitiveFieldsJson: the project's own field names to mask, e.g. ["EmpSalary","MobileNo"]. */
IF OBJECT_ID(N'dbo.MobileCode_ProjectLogSetting', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectLogSetting (
    ProjectID            INT            NOT NULL CONSTRAINT PK_MobileCode_ProjectLogSetting PRIMARY KEY
                                        CONSTRAINT FK_MobileCode_ProjectLogSetting_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    FullCaptureUntilUtc  DATETIME2(0)   NULL,       -- results are kept until then (NULL: off)
    FullCaptureAppUser   NVARCHAR(128)  NULL,       -- only this app user's calls (NULL: every user)
    FullCaptureBy        INT            NULL CONSTRAINT FK_MobileCode_ProjectLogSetting_FullBy REFERENCES dbo.MobileCode_User(UserID),
    SensitiveFieldsJson  NVARCHAR(2000) NULL,
    UpdatedBy            INT            NULL CONSTRAINT FK_MobileCode_ProjectLogSetting_User REFERENCES dbo.MobileCode_User(UserID),
    UpdatedAtUtc         DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_ProjectLogSetting_At DEFAULT SYSUTCDATETIME()
);
GO
/* ---------- Project plugins (Data > Plugins) ----------
   Device features from Expo packages that a "Call plugin" step can use. The list of plugins is fixed in the Studio
   (generator/app-template/shared/pluginCatalog.js); a row says a project turned one on, with its settings
   (permission messages), e.g. {"cameraPermission":"Allow BuildMate to take photos of invoices."}. */
IF OBJECT_ID(N'dbo.MobileCode_ProjectPlugin', N'U') IS NULL
CREATE TABLE dbo.MobileCode_ProjectPlugin (
    ProjectID      INT            NOT NULL CONSTRAINT FK_MobileCode_ProjectPlugin_Project REFERENCES dbo.MobileCode_Project(ProjectID),
    PluginKey      NVARCHAR(40)   NOT NULL,
    IsEnabled      BIT            NOT NULL CONSTRAINT DF_MobileCode_ProjectPlugin_Enabled DEFAULT 1,
    SettingsJson   NVARCHAR(4000) NULL,
    UpdatedBy      INT            NULL CONSTRAINT FK_MobileCode_ProjectPlugin_User REFERENCES dbo.MobileCode_User(UserID),
    UpdatedAtUtc   DATETIME2(0)   NOT NULL CONSTRAINT DF_MobileCode_ProjectPlugin_At DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_MobileCode_ProjectPlugin PRIMARY KEY (ProjectID, PluginKey)
);
GO
