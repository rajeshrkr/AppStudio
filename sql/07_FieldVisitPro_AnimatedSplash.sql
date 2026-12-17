SET XACT_ABORT ON;
GO

/*
Creates or updates the "Animated Splash" screen for Field Visit Pro.

The landing configuration is stored only in MobileCode_Screen.LandingConfigJson.
The next screen is selected from the project's first active regular screen.
*/
BEGIN TRANSACTION;

DECLARE @ProjectID INT;
DECLARE @NextScreenID INT;
DECLARE @SplashScreenID INT;
DECLARE @LandingConfigJson NVARCHAR(MAX);

SELECT TOP (1) @ProjectID = ProjectID
FROM dbo.MobileCode_Project
WHERE IsDeleted = 0
  AND LOWER(REPLACE(REPLACE(REPLACE(ProjectName, N' ', N''), N'-', N''), N'_', N'')) = N'fieldvisitpro'
ORDER BY ProjectID;

IF @ProjectID IS NULL
    THROW 50404, N'Field Visit Pro project was not found.', 1;

SELECT TOP (1) @NextScreenID = ScreenID
FROM dbo.MobileCode_Screen
WHERE ProjectID = @ProjectID
  AND IsDeleted = 0
  AND Status = N'Active'
  AND ScreenType = N'Screen'
ORDER BY ScreenID;

IF @NextScreenID IS NULL
    THROW 50400, N'Field Visit Pro needs an active regular screen for the splash navigation.', 1;

SELECT @LandingConfigJson =
(
    SELECT
        N'' AS logoUri,
        N'Field Visit Pro' AS slogan,
        N'#153B78' AS backgroundColor,
        N'zoom' AS logoAnimation,
        N'fade' AS sloganAnimation,
        3 AS durationSeconds,
        @NextScreenID AS nextScreenId,
        N'fixed' AS navigationMode
    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
);

SELECT @SplashScreenID = ScreenID
FROM dbo.MobileCode_Screen
WHERE ProjectID = @ProjectID
  AND ScreenName = N'Animated Splash'
  AND IsDeleted = 0;

UPDATE dbo.MobileCode_Screen
SET IsAppStartScreen = 0
WHERE ProjectID = @ProjectID
  AND IsAppStartScreen = 1
  AND (@SplashScreenID IS NULL OR ScreenID <> @SplashScreenID);

IF @SplashScreenID IS NULL
BEGIN
    INSERT INTO dbo.MobileCode_Screen
    (
        ProjectID,
        ScreenName,
        Description,
        ScreenType,
        Status,
        IsAppStartScreen,
        LandingConfigJson,
        CreatedBy
    )
    VALUES
    (
        @ProjectID,
        N'Animated Splash',
        N'Animated splash screen for Field Visit Pro',
        N'AnimatedLanding',
        N'Active',
        1,
        @LandingConfigJson,
        N'SQL Migration'
    );

    SET @SplashScreenID = CAST(SCOPE_IDENTITY() AS INT);
END
ELSE
BEGIN
    UPDATE dbo.MobileCode_Screen
    SET Description = N'Animated splash screen for Field Visit Pro',
        ScreenType = N'AnimatedLanding',
        Status = N'Active',
        IsAppStartScreen = 1,
        LandingConfigJson = @LandingConfigJson,
        UpdatedBy = N'SQL Migration',
        UpdatedDate = SYSUTCDATETIME()
    WHERE ScreenID = @SplashScreenID
      AND ProjectID = @ProjectID
      AND IsDeleted = 0;

    IF @@ROWCOUNT <> 1
        THROW 50409, N'Animated Splash screen changed during migration.', 1;
END;

UPDATE dbo.MobileCode_Project
SET UpdatedBy = N'SQL Migration',
    UpdatedDate = SYSUTCDATETIME()
WHERE ProjectID = @ProjectID;

COMMIT TRANSACTION;

SELECT
    @ProjectID AS ProjectID,
    @SplashScreenID AS ScreenID,
    N'Animated Splash' AS ScreenName,
    @NextScreenID AS NextScreenID,
    @LandingConfigJson AS LandingConfigJson;
GO
