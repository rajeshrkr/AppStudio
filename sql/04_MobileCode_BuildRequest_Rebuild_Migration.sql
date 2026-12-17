SET XACT_ABORT ON;
GO

IF OBJECT_ID(N'MobileCode_BuildAttempt',N'U') IS NULL
 CREATE TABLE MobileCode_BuildAttempt(AttemptID INT IDENTITY(1,1) PRIMARY KEY,BuildRequestID INT NOT NULL REFERENCES MobileCode_BuildRequest(BuildRequestID),AttemptNumber INT NOT NULL,StartedBy INT NOT NULL REFERENCES MobileCode_User(UserID),StartedDate DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),FinishedDate DATETIME2 NULL,Status NVARCHAR(20) NOT NULL,CONSTRAINT UQ_MobileCode_BuildAttempt_RequestNumber UNIQUE(BuildRequestID,AttemptNumber));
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
