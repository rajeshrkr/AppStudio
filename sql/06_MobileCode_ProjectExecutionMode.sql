-- Run once against the existing Studio database. No changes to source databases.
IF OBJECT_ID('dbo.MobileCode_ProjectExecutionMode','U') IS NULL
BEGIN
  CREATE TABLE dbo.MobileCode_ProjectExecutionMode (
    ProjectID INT NOT NULL PRIMARY KEY,
    ExecutionMode VARCHAR(20) NOT NULL CONSTRAINT DF_MobileCode_ExecutionMode DEFAULT ('DIRECT_SP'),
    GenericApiUrlDev NVARCHAR(400) NULL,
    GenericApiUrlTest NVARCHAR(400) NULL,
    GenericApiUrlProd NVARCHAR(400) NULL,
    UpdatedBy INT NULL,
    UpdatedAtUtc DATETIME2(3) NOT NULL CONSTRAINT DF_MobileCode_ExecutionModeUpdated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT CK_MobileCode_ExecutionMode CHECK (ExecutionMode IN ('DIRECT_SP','REST_API','GENERIC_API'))
  );
END;
GO
