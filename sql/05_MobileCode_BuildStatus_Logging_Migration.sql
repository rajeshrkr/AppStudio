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
 SELECT b.BuildRequestID,b.ProjectID,p.ProjectName,b.RequestedBy,b.Remarks,b.Status,b.ApprovalStatus,b.BuildStatus,b.RequestedDate,b.ReviewedBy,b.ReviewedDate,b.ReviewRemarks,(SELECT COUNT(*) FROM MobileCode_BuildAttempt a WHERE a.BuildRequestID=b.BuildRequestID) AS AttemptCount
 FROM MobileCode_BuildRequest b JOIN MobileCode_Project p ON p.ProjectID=b.ProjectID
 WHERE @RoleName=N'Admin' OR EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=b.ProjectID AND pm.UserID=@UserID)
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
 DECLARE @ProjectID INT,@AttemptNumber INT,@AttemptID INT;
 BEGIN TRAN;
 SELECT @ProjectID=ProjectID FROM MobileCode_BuildRequest WITH(UPDLOCK,HOLDLOCK)
 WHERE BuildRequestID=@BuildRequestID AND ApprovalStatus=N'Approved' AND BuildStatus IN(N'NotStarted',N'Failed');
 IF @ProjectID IS NULL BEGIN ROLLBACK; THROW 50409,N'Approved request with no active or completed build required.',1; END;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_ProjectDevelopmentStatus WHERE ProjectID=@ProjectID AND StatusCode=N'APPLICATION_COMPLETED')
 OR NOT EXISTS(SELECT 1 FROM MobileCode_Screen WHERE ProjectID=@ProjectID AND IsDeleted=0)
 OR EXISTS(SELECT 1 FROM MobileCode_Screen s LEFT JOIN MobileCode_ScreenDevelopmentStatus ss ON ss.ScreenID=s.ScreenID
           WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0 AND (ss.StatusCode IS NULL OR ss.StatusCode<>N'SCREEN_COMPLETED'))
 OR EXISTS(SELECT 1 FROM MobileCode_Screen s WHERE s.ProjectID=@ProjectID AND s.IsDeleted=0
           AND NOT EXISTS(SELECT 1 FROM MobileCode_FunctionalTestResult t
                          WHERE t.ScreenID=s.ScreenID AND t.Result=N'PASS'
                          AND t.TestID=(SELECT MAX(t2.TestID) FROM MobileCode_FunctionalTestResult t2 WHERE t2.ScreenID=s.ScreenID)))
 BEGIN ROLLBACK; THROW 51042,N'Build blocked: application, screens and latest functional tests must all be completed.',1; END;
 UPDATE MobileCode_BuildRequest SET BuildStatus=N'Building',Status=N'Approved' WHERE BuildRequestID=@BuildRequestID;
 SELECT @AttemptNumber=ISNULL(MAX(AttemptNumber),0)+1 FROM MobileCode_BuildAttempt WITH(UPDLOCK,HOLDLOCK) WHERE BuildRequestID=@BuildRequestID;
 INSERT INTO MobileCode_BuildAttempt(BuildRequestID,AttemptNumber,StartedBy,Status) VALUES(@BuildRequestID,@AttemptNumber,@AdminUserID,N'Building');
 SET @AttemptID=CONVERT(INT,SCOPE_IDENTITY());
 COMMIT;
 SELECT @ProjectID AS ProjectID,@AttemptID AS AttemptID,@AttemptNumber AS AttemptNumber;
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
 IF NOT EXISTS(SELECT 1 FROM MobileCode_BuildRequest b WHERE b.BuildRequestID=@BuildRequestID AND (@RoleName=N'Admin' OR EXISTS(SELECT 1 FROM MobileCode_ProjectManager pm WHERE pm.ProjectID=b.ProjectID AND pm.UserID=@UserID))) THROW 50403,N'Access denied.',1;
 SELECT AttemptID,AttemptNumber,StartedDate,FinishedDate,Status,ErrorMessage FROM MobileCode_BuildAttempt WHERE BuildRequestID=@BuildRequestID ORDER BY AttemptNumber DESC;
 SELECT l.LogID,l.AttemptID,l.LogTime,l.StepCode,l.LogLevel,l.Message FROM MobileCode_BuildLog l JOIN MobileCode_BuildAttempt a ON a.AttemptID=l.AttemptID WHERE a.BuildRequestID=@BuildRequestID ORDER BY l.LogID;
END
GO
