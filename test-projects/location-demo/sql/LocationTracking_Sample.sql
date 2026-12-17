/* Location & Tracking - sample business procedures (Increment 76). Run on the BUSINESS database (not the Studio DB).
   1. MobileCodeSample_Attendance_Sites_sp  - geofence: the approved sites of an employee
      Project > Settings > Location & Tracking > Geofence > Stored procedure; map @EmpCode = "User code".
   2. MobileCodeSample_Vehicle_Track_Save_sp - tracking: saves a batch of GPS points sent by the app
      Tracking > Stored procedure; map @EmpCode = "User code", @TripID = "Trip ID", @PointsJson = "GPS points (JSON)".
   The user code comes from the "Save login session" step (User code). Then allow both procedures for the project
   (Stored Procedures) and register them as gateway operations with the Anonymous role for export.
   Safe to re-run. */
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID(N'dbo.MobileCodeSample_EmployeeSite', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MobileCodeSample_EmployeeSite (
        EmployeeSiteID INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_EmployeeSite PRIMARY KEY,
        EmpCode        NVARCHAR(20)  NOT NULL,
        SiteName       NVARCHAR(100) NOT NULL,
        Latitude       DECIMAL(9,6)  NOT NULL,
        Longitude      DECIMAL(9,6)  NOT NULL,
        RadiusMeters   INT           NOT NULL CONSTRAINT DF_MobileCodeSample_EmployeeSite_Radius DEFAULT (150),
        IsActive       BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_EmployeeSite_Active DEFAULT (1),
        CONSTRAINT CK_MobileCodeSample_EmployeeSite_Radius CHECK (RadiusMeters BETWEEN 10 AND 5000)
    );
    CREATE INDEX IX_MobileCodeSample_EmployeeSite_EmpCode ON dbo.MobileCodeSample_EmployeeSite (EmpCode) WHERE IsActive = 1;
END
GO

IF OBJECT_ID(N'dbo.MobileCodeSample_GpsPoint', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MobileCodeSample_GpsPoint (
        GpsPointID   BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MobileCodeSample_GpsPoint PRIMARY KEY,
        EmpCode      NVARCHAR(20)  NOT NULL,
        TripID       NVARCHAR(40)  NULL,
        Latitude     DECIMAL(9,6)  NOT NULL,
        Longitude    DECIMAL(9,6)  NOT NULL,
        AccuracyM    DECIMAL(7,1)  NULL,
        SpeedMps     DECIMAL(7,2)  NULL,
        Heading      DECIMAL(5,1)  NULL,
        CapturedAt   DATETIME2(0)  NOT NULL,
        IsBackground BIT           NOT NULL CONSTRAINT DF_MobileCodeSample_GpsPoint_Bg DEFAULT (0),
        ReceivedAt   DATETIME2(0)  NOT NULL CONSTRAINT DF_MobileCodeSample_GpsPoint_Received DEFAULT (SYSUTCDATETIME())
    );
    CREATE INDEX IX_MobileCodeSample_GpsPoint_Emp_Time ON dbo.MobileCodeSample_GpsPoint (EmpCode, CapturedAt);
    CREATE INDEX IX_MobileCodeSample_GpsPoint_Trip ON dbo.MobileCodeSample_GpsPoint (TripID) WHERE TripID IS NOT NULL;
END
GO

/* Sample sites (only when the table is empty). */
IF NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_EmployeeSite)
    INSERT INTO dbo.MobileCodeSample_EmployeeSite (EmpCode, SiteName, Latitude, Longitude, RadiusMeters)
    VALUES (N'E1001', N'Chennai Head Office', 13.082700, 80.270700, 150),
           (N'E1001', N'Guindy Plant',        13.006700, 80.220600, 300),
           (N'E1002', N'Sivakasi Branch',      9.453300, 77.802400, 200);
GO

/* Geofence: the employee's approved sites. Columns the app reads: SiteName, Latitude, Longitude, RadiusMeters. */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_Attendance_Sites_sp
    @EmpCode NVARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT s.SiteName, s.Latitude, s.Longitude, s.RadiusMeters
    FROM dbo.MobileCodeSample_EmployeeSite s
    WHERE s.EmpCode = LTRIM(RTRIM(@EmpCode)) AND s.IsActive = 1
    ORDER BY s.SiteName;
END
GO

/* Tracking: one batch of GPS points.
   @PointsJson = [{ "latitude", "longitude", "accuracy", "speed", "heading", "altitude", "capturedAt", "tripId", "background" }]
   Returns MsgCode 0 when saved. Points already received (same employee and time) are skipped, so a resent batch
   (e.g. after a network timeout) does not create duplicates. */
CREATE OR ALTER PROCEDURE dbo.MobileCodeSample_Vehicle_Track_Save_sp
    @EmpCode    NVARCHAR(20),
    @TripID     NVARCHAR(40)  = NULL,
    @PointsJson NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NULLIF(LTRIM(RTRIM(@EmpCode)), N'') IS NULL
    BEGIN
        SELECT 1 AS MsgCode, N'Employee code is required.' AS MsgDesc, 0 AS SavedCount;
        RETURN;
    END;
    IF @PointsJson IS NULL OR ISJSON(@PointsJson) <> 1
    BEGIN
        SELECT 2 AS MsgCode, N'GPS points must be a JSON array.' AS MsgDesc, 0 AS SavedCount;
        RETURN;
    END;

    DECLARE @Points TABLE (Latitude DECIMAL(9,6), Longitude DECIMAL(9,6), AccuracyM DECIMAL(7,1), SpeedMps DECIMAL(7,2),
                           Heading DECIMAL(5,1), CapturedAt DATETIME2(0), TripID NVARCHAR(40), IsBackground BIT);
    INSERT INTO @Points
    SELECT j.latitude, j.longitude, j.accuracy, j.speed, j.heading,
           CONVERT(DATETIME2(0), LEFT(j.capturedAt, 19), 126),
           COALESCE(NULLIF(j.tripId, N''), NULLIF(@TripID, N'')), ISNULL(j.background, 0)
    FROM OPENJSON(@PointsJson)
         WITH (latitude DECIMAL(9,6), longitude DECIMAL(9,6), accuracy DECIMAL(7,1), speed DECIMAL(7,2), heading DECIMAL(5,1),
               capturedAt NVARCHAR(40), tripId NVARCHAR(40), background BIT) j
    WHERE j.latitude BETWEEN -90 AND 90 AND j.longitude BETWEEN -180 AND 180 AND j.capturedAt IS NOT NULL;

    INSERT INTO dbo.MobileCodeSample_GpsPoint (EmpCode, TripID, Latitude, Longitude, AccuracyM, SpeedMps, Heading, CapturedAt, IsBackground)
    SELECT DISTINCT @EmpCode, p.TripID, p.Latitude, p.Longitude, p.AccuracyM, p.SpeedMps, p.Heading, p.CapturedAt, p.IsBackground
    FROM @Points p
    WHERE NOT EXISTS (SELECT 1 FROM dbo.MobileCodeSample_GpsPoint g WHERE g.EmpCode = @EmpCode AND g.CapturedAt = p.CapturedAt);
    DECLARE @Saved INT = @@ROWCOUNT;

    SELECT 0 AS MsgCode, N'GPS points saved.' AS MsgDesc, @Saved AS SavedCount;
END
GO
