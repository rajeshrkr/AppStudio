/* Removes the BuildMate Rewards sample (procedures, then tables). Run on the same TEST / DEMO database as
   BuildMateRewards.sql. Remove the procedures from the project's allowed list in the Studio first. */
SET NOCOUNT ON;
DECLARE @sql NVARCHAR(MAX) = N'';
SELECT @sql += N'DROP PROCEDURE dbo.' + QUOTENAME(name) + N';' + CHAR(10)
FROM sys.procedures WHERE name LIKE N'MobileCodeSample[_]BM[_]%';
EXEC sys.sp_executesql @sql;
GO
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Notification;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_RewardOrderItem;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_RewardOrder;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_CartItem;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Reward;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Claim;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Coupon;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Product;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Member;
DROP TABLE IF EXISTS dbo.MobileCodeSample_BM_Config;
GO
PRINT N'BuildMate Rewards sample removed.';
GO
