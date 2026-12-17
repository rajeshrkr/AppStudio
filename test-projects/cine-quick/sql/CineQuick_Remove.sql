/* Removes the CineQuick sample (procedures, then tables). Run on the same TEST / DEMO database as CineQuick.sql.
   Remove the procedures from the project's allowed list in the Studio first. */
SET NOCOUNT ON;
DECLARE @sql NVARCHAR(MAX) = N'';
SELECT @sql += N'DROP PROCEDURE dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.procedures WHERE name LIKE N'MobileCodeSample[_]CQ[_]%';
EXEC sys.sp_executesql @sql;
GO
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_BookingSeat;
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_Booking;
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_Show;
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_ScreenSeat;
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_Screen;
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_Movie;
DROP TABLE IF EXISTS dbo.MobileCodeSample_CQ_Customer;
GO
PRINT N'CineQuick sample removed.';
GO
