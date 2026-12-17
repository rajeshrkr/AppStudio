/* =====================================================================
   Certificate Approval Demo - test project for React Native Low-Code Studio
   One script: tables, sample data and stored procedures.
   Run in an ISOLATED DEVELOPMENT database only (the one listed in RNLCS_SQL_TEST_DATABASES).
   Safe to re-run: drops and recreates the demo objects. SQL Server 2016 SP1+ (CREATE OR ALTER).

   Procedures that change data return ONE result set whose first row has
     MsgCode  0 = success, 1 = business/validation error, 2 = unexpected error
     MsgDesc  a message that can be shown to the user as is
   Parameter types are NVARCHAR / INT only (what the Studio SQL test runner accepts).
   ===================================================================== */
SET NOCOUNT ON;
GO

IF OBJECT_ID('MobileCodeSample_CertTrail', 'U')    IS NOT NULL DROP TABLE MobileCodeSample_CertTrail;
IF OBJECT_ID('MobileCodeSample_CertDocument', 'U') IS NOT NULL DROP TABLE MobileCodeSample_CertDocument;
IF OBJECT_ID('MobileCodeSample_Certificate', 'U')  IS NOT NULL DROP TABLE MobileCodeSample_Certificate;
IF OBJECT_ID('MobileCodeSample_Approver', 'U')     IS NOT NULL DROP TABLE MobileCodeSample_Approver;
GO

/* ---------------------------------------------------------------- tables */

/* Approvers who sign in to the app. Passwords are stored as salted SHA2-256 hashes. */
CREATE TABLE MobileCodeSample_Approver (
    ApproverID    INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_Approver PRIMARY KEY,
    ApproverCode  NVARCHAR(20)      NOT NULL CONSTRAINT UQ_MobileCodeSample_Approver_Code UNIQUE,
    ApproverName  NVARCHAR(100)     NOT NULL,
    PasswordSalt  UNIQUEIDENTIFIER  NOT NULL CONSTRAINT DF_MobileCodeSample_Approver_Salt DEFAULT NEWID(),
    PasswordHash  VARBINARY(32)     NOT NULL,
    IsActive      BIT               NOT NULL CONSTRAINT DF_MobileCodeSample_Approver_IsActive DEFAULT 1
);
GO

/* Certificates waiting for (or past) approval. */
CREATE TABLE MobileCodeSample_Certificate (
    CertID          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_Certificate PRIMARY KEY,
    CertNo          NVARCHAR(40)      NOT NULL CONSTRAINT UQ_MobileCodeSample_Certificate_No UNIQUE,
    Frequency       NVARCHAR(20)      NOT NULL,          -- WEEKLY / MONTHLY / QUARTERLY
    Location        NVARCHAR(20)      NOT NULL,          -- plant / site code, e.g. ALA
    CertType        NVARCHAR(20)      NOT NULL,          -- EXTERNAL / INTERNAL
    WorkCentre      NVARCHAR(20)      NOT NULL,          -- e.g. SRPC
    WeekNo          INT               NOT NULL,
    CertYear        INT               NOT NULL,
    RaisedBy        NVARCHAR(100)     NOT NULL,
    ApproverCode    NVARCHAR(20)      NOT NULL,
    PeriodFrom      DATE              NOT NULL,
    PeriodTo        DATE              NOT NULL,
    WorkStatus      NVARCHAR(20)      NOT NULL,          -- status of the certified work, e.g. COMPLETED
    ApprovalStatus  NVARCHAR(20)      NOT NULL CONSTRAINT DF_MobileCodeSample_Certificate_Approval DEFAULT N'PENDING',
                                                         -- PENDING / AUTHORIZED / RETURNED
    ApprovalRemarks NVARCHAR(500)     NULL,
    ActionedOn      DATETIME2(0)      NULL,
    CONSTRAINT CK_MobileCodeSample_Certificate_Approval CHECK (ApprovalStatus IN (N'PENDING', N'AUTHORIZED', N'RETURNED')),
    CONSTRAINT CK_MobileCodeSample_Certificate_Period CHECK (PeriodTo >= PeriodFrom)
);
GO

CREATE TABLE MobileCodeSample_CertDocument (
    DocumentID  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_CertDocument PRIMARY KEY,
    CertID      INT               NOT NULL CONSTRAINT FK_MobileCodeSample_CertDocument_Cert REFERENCES MobileCodeSample_Certificate (CertID),
    DocName     NVARCHAR(150)     NOT NULL,
    DocType     NVARCHAR(20)      NOT NULL,
    SizeKB      INT               NOT NULL,
    UploadedBy  NVARCHAR(100)     NOT NULL,
    UploadedOn  DATETIME2(0)      NOT NULL
);
GO

/* Approval trail shown by the Workflow / Timeline component. */
CREATE TABLE MobileCodeSample_CertTrail (
    TrailID     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_CertTrail PRIMARY KEY,
    CertID      INT               NOT NULL CONSTRAINT FK_MobileCodeSample_CertTrail_Cert REFERENCES MobileCodeSample_Certificate (CertID),
    StepNo      INT               NOT NULL,
    ActorName   NVARCHAR(120)     NOT NULL,
    StepStatus  NVARCHAR(60)      NOT NULL,
    Remarks     NVARCHAR(500)     NULL,
    ActionTime  DATETIME2(0)      NOT NULL
);
GO

/* ---------------------------------------------------------------- sample data */

/* Demo approvers: M01625 / Approve@123, M02210 / Approve@123, M09999 / Approve@123 (disabled). */
DECLARE @s1 UNIQUEIDENTIFIER = NEWID(), @s2 UNIQUEIDENTIFIER = NEWID(), @s3 UNIQUEIDENTIFIER = NEWID();
INSERT INTO MobileCodeSample_Approver (ApproverCode, ApproverName, PasswordSalt, PasswordHash, IsActive) VALUES
 (N'M01625', N'MUTHUSAMY P', @s1, HASHBYTES('SHA2_256', CONVERT(NVARCHAR(36), @s1) + N'Approve@123'), 1),
 (N'M02210', N'KAVITHA R',   @s2, HASHBYTES('SHA2_256', CONVERT(NVARCHAR(36), @s2) + N'Approve@123'), 1),
 (N'M09999', N'RETIRED USER',@s3, HASHBYTES('SHA2_256', CONVERT(NVARCHAR(36), @s3) + N'Approve@123'), 0);

INSERT INTO MobileCodeSample_Certificate
 (CertNo, Frequency, Location, CertType, WorkCentre, WeekNo, CertYear, RaisedBy, ApproverCode, PeriodFrom, PeriodTo, WorkStatus, ApprovalStatus, ApprovalRemarks, ActionedOn) VALUES
 (N'ALACERT/00850/2023', N'WEEKLY',    N'ALA', N'EXTERNAL', N'SRPC', 53, 2023, N'NAGAVARA THARAJAN D', N'M01625', '2023-12-31', '2023-12-31', N'COMPLETED',   N'PENDING', NULL, NULL),
 (N'ALACERT/00849/2023', N'WEEKLY',    N'ALA', N'EXTERNAL', N'SRPC', 52, 2023, N'NAGAVARA THARAJAN D', N'M01625', '2023-12-24', '2023-12-30', N'COMPLETED',   N'PENDING', NULL, NULL),
 (N'ALACERT/00851/2023', N'WEEKLY',    N'ALA', N'INTERNAL', N'MECH', 53, 2023, N'SURESH K',            N'M01625', '2023-12-31', '2023-12-31', N'IN PROGRESS', N'PENDING', NULL, NULL),
 (N'TUTCERT/00112/2023', N'MONTHLY',   N'TUT', N'EXTERNAL', N'SRPC', 52, 2023, N'ANAND M',             N'M01625', '2023-12-01', '2023-12-31', N'COMPLETED',   N'PENDING', NULL, NULL),
 (N'ALACERT/00845/2023', N'WEEKLY',    N'ALA', N'EXTERNAL', N'ELEC', 51, 2023, N'PRIYA S',             N'M01625', '2023-12-17', '2023-12-23', N'COMPLETED',   N'AUTHORIZED', N'Checked on site.', '2023-12-26T10:15:00'),
 (N'MDUCERT/00033/2023', N'QUARTERLY', N'MDU', N'EXTERNAL', N'CIVL', 52, 2023, N'RAMESH V',            N'M02210', '2023-10-01', '2023-12-31', N'COMPLETED',   N'PENDING', NULL, NULL),
 (N'MDUCERT/00034/2023', N'WEEKLY',    N'MDU', N'INTERNAL', N'SRPC', 53, 2023, N'RAMESH V',            N'M02210', '2023-12-31', '2023-12-31', N'COMPLETED',   N'PENDING', NULL, NULL);

/* Two documents for most certificates. */
INSERT INTO MobileCodeSample_CertDocument (CertID, DocName, DocType, SizeKB, UploadedBy, UploadedOn)
SELECT c.CertID, d.DocName, d.DocType, d.SizeKB, c.RaisedBy, DATEADD(HOUR, d.HoursAfter, CAST(c.PeriodTo AS DATETIME2(0)))
FROM MobileCodeSample_Certificate c
CROSS JOIN (VALUES (N'Work completion report', N'PDF', 245, 10),
                   (N'Site photographs',       N'JPG', 1830, 11),
                   (N'Measurement sheet',      N'XLSX', 64, 12)) d (DocName, DocType, SizeKB, HoursAfter)
WHERE c.CertNo <> N'ALACERT/00851/2023' OR d.DocType = N'PDF';

/* Trail: raised -> verified -> waiting with the approver (or actioned). */
INSERT INTO MobileCodeSample_CertTrail (CertID, StepNo, ActorName, StepStatus, Remarks, ActionTime)
SELECT CertID, 1, RaisedBy, N'Raised', NULL, DATEADD(HOUR, 9, CAST(PeriodTo AS DATETIME2(0))) FROM MobileCodeSample_Certificate
UNION ALL
SELECT CertID, 2, N'JAYAKUMAR T (S00412)', N'Verified', N'Quantities verified.', DATEADD(HOUR, 15, CAST(PeriodTo AS DATETIME2(0))) FROM MobileCodeSample_Certificate
UNION ALL
SELECT c.CertID, 3, a.ApproverName + N' (' + a.ApproverCode + N')',
       CASE c.ApprovalStatus WHEN N'PENDING' THEN N'Pending authorization' WHEN N'AUTHORIZED' THEN N'Authorized' ELSE N'Returned' END,
       c.ApprovalRemarks, COALESCE(c.ActionedOn, DATEADD(HOUR, 16, CAST(c.PeriodTo AS DATETIME2(0))))
FROM MobileCodeSample_Certificate c JOIN MobileCodeSample_Approver a ON a.ApproverCode = c.ApproverCode;
GO

/* ---------------------------------------------------------------- stored procedures */

/* Login: approver code + password. */
CREATE OR ALTER PROCEDURE MobileCodeSample_Approver_Login_sp
    @ApproverCode NVARCHAR(20),
    @Password     NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;
    BEGIN TRY
        SET @ApproverCode = UPPER(LTRIM(RTRIM(ISNULL(@ApproverCode, N''))));
        IF @ApproverCode = N'' OR ISNULL(@Password, N'') = N''
        BEGIN
            SELECT 1 AS MsgCode, N'Enter your approver ID and password.' AS MsgDesc,
                   CAST(NULL AS NVARCHAR(20)) AS ApproverCode, CAST(NULL AS NVARCHAR(100)) AS ApproverName;
            RETURN;
        END;

        DECLARE @Name NVARCHAR(100), @IsActive BIT, @Ok BIT = 0;
        SELECT @Name = ApproverName, @IsActive = IsActive,
               @Ok = CASE WHEN PasswordHash = HASHBYTES('SHA2_256', CONVERT(NVARCHAR(36), PasswordSalt) + @Password) THEN 1 ELSE 0 END
        FROM MobileCodeSample_Approver WHERE ApproverCode = @ApproverCode;

        IF @Name IS NULL OR @Ok = 0
        BEGIN
            SELECT 1 AS MsgCode, N'Invalid approver ID or password.' AS MsgDesc,
                   CAST(NULL AS NVARCHAR(20)) AS ApproverCode, CAST(NULL AS NVARCHAR(100)) AS ApproverName;
            RETURN;
        END;
        IF @IsActive = 0
        BEGIN
            SELECT 1 AS MsgCode, N'Your approver account is disabled.' AS MsgDesc,
                   CAST(NULL AS NVARCHAR(20)) AS ApproverCode, CAST(NULL AS NVARCHAR(100)) AS ApproverName;
            RETURN;
        END;
        SELECT 0 AS MsgCode, N'Welcome, ' + @Name + N'.' AS MsgDesc, @ApproverCode AS ApproverCode, @Name AS ApproverName;
    END TRY
    BEGIN CATCH
        SELECT 2 AS MsgCode, N'Sign in is not available right now. Please try again.' AS MsgDesc,
               CAST(NULL AS NVARCHAR(20)) AS ApproverCode, CAST(NULL AS NVARCHAR(100)) AS ApproverName;
    END CATCH;
END;
GO

/* Certificates waiting for this approver (List / Card List). */
CREATE OR ALTER PROCEDURE MobileCodeSample_Cert_PendingList_sp
    @ApproverCode NVARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT c.CertID,
           c.CertNo + N' (' + c.Frequency + N')'                                   AS CertTitle,
           c.Location + N' · ' + c.WorkCentre + N' · ' + c.CertType                 AS SubTitle,
           N'Raised by ' + c.RaisedBy                                               AS RaisedByText,
           CAST(c.WeekNo AS NVARCHAR(4)) + N' - ' + CAST(c.CertYear AS NVARCHAR(4)) AS WeekYear,
           c.ApprovalStatus
    FROM MobileCodeSample_Certificate c
    WHERE c.ApproverCode = UPPER(LTRIM(RTRIM(ISNULL(@ApproverCode, N'')))) AND c.ApprovalStatus = N'PENDING'
    ORDER BY c.PeriodTo DESC, c.CertNo DESC;
END;
GO

/* One certificate, display-ready (Approval Details). */
CREATE OR ALTER PROCEDURE MobileCodeSample_Cert_Get_sp
    @CertID       INT,
    @ApproverCode NVARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT c.CertID,
           c.CertNo + N' (' + c.Frequency + N')'                                     AS CertTitle,
           c.Location, c.CertType, c.WorkCentre,
           CAST(c.WeekNo AS NVARCHAR(4)) + N' - ' + CAST(c.CertYear AS NVARCHAR(4))   AS WeekYear,
           c.RaisedBy,
           a.ApproverName + N' (' + a.ApproverCode + N')'                             AS ApproverText,
           CONVERT(NVARCHAR(10), c.PeriodFrom, 23) + N' - ' + CONVERT(NVARCHAR(10), c.PeriodTo, 23) AS PeriodText,
           c.WorkStatus,
           c.ApprovalStatus
    FROM MobileCodeSample_Certificate c
    JOIN MobileCodeSample_Approver a ON a.ApproverCode = c.ApproverCode
    WHERE c.CertID = @CertID AND c.ApproverCode = UPPER(LTRIM(RTRIM(ISNULL(@ApproverCode, N''))));
END;
GO

CREATE OR ALTER PROCEDURE MobileCodeSample_Cert_Documents_sp
    @CertID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT DocumentID, DocName,
           DocType + N' · ' + CASE WHEN SizeKB >= 1024 THEN CONVERT(NVARCHAR(10), CAST(SizeKB / 1024.0 AS DECIMAL(6,1))) + N' MB'
                                   ELSE CAST(SizeKB AS NVARCHAR(10)) + N' KB' END AS DocInfo,
           N'Uploaded by ' + UploadedBy AS UploadedText,
           CONVERT(NVARCHAR(10), UploadedOn, 23) AS UploadedOn
    FROM MobileCodeSample_CertDocument
    WHERE CertID = @CertID
    ORDER BY DocumentID;
END;
GO

/* Approval trail (Workflow / Timeline: name, status, time, order). */
CREATE OR ALTER PROCEDURE MobileCodeSample_Cert_Trail_sp
    @CertID INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT StepNo,
           ActorName + CASE WHEN Remarks IS NULL THEN N'' ELSE N' — ' + Remarks END AS ActorName,
           StepStatus,
           FORMAT(ActionTime, 'dd MMM yyyy hh:mm tt') AS ActionTime
    FROM MobileCodeSample_CertTrail
    WHERE CertID = @CertID
    ORDER BY StepNo;
END;
GO

/* AUTHORIZE: only the assigned approver, only while PENDING. */
CREATE OR ALTER PROCEDURE MobileCodeSample_Cert_Authorize_sp
    @CertID       INT,
    @ApproverCode NVARCHAR(20),
    @Remarks      NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @ApproverCode = UPPER(LTRIM(RTRIM(ISNULL(@ApproverCode, N''))));
        SET @Remarks = NULLIF(LTRIM(RTRIM(@Remarks)), N'');
        DECLARE @CertNo NVARCHAR(40), @Status NVARCHAR(20), @Owner NVARCHAR(20), @Name NVARCHAR(100);
        SELECT @CertNo = CertNo, @Status = ApprovalStatus, @Owner = ApproverCode FROM MobileCodeSample_Certificate WHERE CertID = @CertID;

        IF @CertNo IS NULL BEGIN SELECT 1 AS MsgCode, N'Certificate not found.' AS MsgDesc; RETURN; END;
        IF @Owner <> @ApproverCode BEGIN SELECT 1 AS MsgCode, N'This certificate is assigned to another approver.' AS MsgDesc; RETURN; END;
        IF @Status <> N'PENDING' BEGIN SELECT 1 AS MsgCode, @CertNo + N' is already ' + LOWER(@Status) + N'.' AS MsgDesc; RETURN; END;
        SELECT @Name = ApproverName FROM MobileCodeSample_Approver WHERE ApproverCode = @ApproverCode;

        BEGIN TRANSACTION;
            UPDATE MobileCodeSample_Certificate
            SET ApprovalStatus = N'AUTHORIZED', ApprovalRemarks = @Remarks, ActionedOn = SYSDATETIME()
            WHERE CertID = @CertID AND ApprovalStatus = N'PENDING';
            UPDATE MobileCodeSample_CertTrail
            SET StepStatus = N'Authorized', Remarks = @Remarks, ActionTime = SYSDATETIME()
            WHERE CertID = @CertID AND StepStatus = N'Pending authorization';
        COMMIT TRANSACTION;

        SELECT 0 AS MsgCode, @CertNo + N' authorized.' AS MsgDesc;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        SELECT 2 AS MsgCode, N'The certificate could not be authorized. Please try again.' AS MsgDesc;
    END CATCH;
END;
GO

/* Return (reject): a reason of at least 5 characters is required. */
CREATE OR ALTER PROCEDURE MobileCodeSample_Cert_Return_sp
    @CertID       INT,
    @ApproverCode NVARCHAR(20),
    @Reason       NVARCHAR(500)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRY
        SET @ApproverCode = UPPER(LTRIM(RTRIM(ISNULL(@ApproverCode, N''))));
        SET @Reason = LTRIM(RTRIM(ISNULL(@Reason, N'')));
        DECLARE @CertNo NVARCHAR(40), @Status NVARCHAR(20), @Owner NVARCHAR(20);
        SELECT @CertNo = CertNo, @Status = ApprovalStatus, @Owner = ApproverCode FROM MobileCodeSample_Certificate WHERE CertID = @CertID;

        IF @CertNo IS NULL BEGIN SELECT 1 AS MsgCode, N'Certificate not found.' AS MsgDesc; RETURN; END;
        IF @Owner <> @ApproverCode BEGIN SELECT 1 AS MsgCode, N'This certificate is assigned to another approver.' AS MsgDesc; RETURN; END;
        IF @Status <> N'PENDING' BEGIN SELECT 1 AS MsgCode, @CertNo + N' is already ' + LOWER(@Status) + N'.' AS MsgDesc; RETURN; END;
        IF LEN(@Reason) < 5 BEGIN SELECT 1 AS MsgCode, N'Enter the reject reason (at least 5 characters).' AS MsgDesc; RETURN; END;

        BEGIN TRANSACTION;
            UPDATE MobileCodeSample_Certificate
            SET ApprovalStatus = N'RETURNED', ApprovalRemarks = @Reason, ActionedOn = SYSDATETIME()
            WHERE CertID = @CertID AND ApprovalStatus = N'PENDING';
            UPDATE MobileCodeSample_CertTrail
            SET StepStatus = N'Returned', Remarks = @Reason, ActionTime = SYSDATETIME()
            WHERE CertID = @CertID AND StepStatus = N'Pending authorization';
        COMMIT TRANSACTION;

        SELECT 0 AS MsgCode, @CertNo + N' returned to ' + N'the originator.' AS MsgDesc;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        SELECT 2 AS MsgCode, N'The certificate could not be returned. Please try again.' AS MsgDesc;
    END CATCH;
END;
GO

/* Quick check after running the script. */
SELECT ApproverCode, COUNT(*) AS PendingCount
FROM MobileCodeSample_Certificate WHERE ApprovalStatus = N'PENDING' GROUP BY ApproverCode;
GO
