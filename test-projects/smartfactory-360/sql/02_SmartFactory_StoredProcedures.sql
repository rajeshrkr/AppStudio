/* SmartFactory 360 mock stored procedures. MsgCode 0=success, 1=error. */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Login_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('login',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('login','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='login' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Dashboard_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('dashboard',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('dashboard','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='dashboard' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Production_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('production',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('production','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='production' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_ProductionPlan_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('production-plan',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('production-plan','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='production-plan' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Quality_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('quality',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('quality','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='quality' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_QualityHold_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('quality-hold',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('quality-hold','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='quality-hold' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Maintenance_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('maintenance',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('maintenance','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='maintenance' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_WorkOrder_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('workorder',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('workorder','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='workorder' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Inventory_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('inventory',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('inventory','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='inventory' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Transfer_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('transfer',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('transfer','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='transfer' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Safety_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('safety',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('safety','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='safety' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Permit_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('permit',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('permit','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='permit' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Energy_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('energy',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('energy','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='energy' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Dispatch_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('dispatch',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('dispatch','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='dispatch' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Fleet_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('fleet',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('fleet','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='fleet' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Approval_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('approval',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('approval','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='approval' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Alerts_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('alerts',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('alerts','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='alerts' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Reports_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('reports',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('reports','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='reports' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Team_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('team',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('team','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='team' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Profile_sp @PlantCode VARCHAR(30)=NULL,@ReferenceNo NVARCHAR(100)=NULL,@InputValue NVARCHAR(500)=NULL,@Action VARCHAR(10)='LIST' AS
BEGIN
 SET NOCOUNT ON;
 SET @PlantCode=COALESCE(NULLIF(@PlantCode,''),'PLANT01');
 IF @Action='SAVE'
 BEGIN
  IF NULLIF(LTRIM(RTRIM(@ReferenceNo)),'') IS NULL BEGIN SELECT 1 AS MsgCode,'Reference is required' AS MsgDesc; RETURN; END;
  INSERT INTO MobileCode_SF_Record(ModuleKey,PlantCode,ReferenceNo,InputValue) VALUES ('settings',@PlantCode,@ReferenceNo,@InputValue);
  INSERT INTO MobileCode_SF_Audit(ModuleKey,ActionName,ReferenceNo) VALUES ('settings','SAVE',@ReferenceNo);
  SELECT 0 AS MsgCode,'Saved mock record' AS MsgDesc,SCOPE_IDENTITY() AS RecordID;
 END
 ELSE
 BEGIN
  SELECT 0 AS MsgCode,'Mock records loaded' AS MsgDesc;
  SELECT TOP (100) RecordID,PlantCode,ReferenceNo,InputValue,RecordStatus,CreatedOn FROM MobileCode_SF_Record WHERE ModuleKey='settings' AND PlantCode=@PlantCode ORDER BY RecordID DESC;
 END
END
GO

/* Increment 90: multi-module workflow. MsgCode 0=success; 1=error. */
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_QualityException_Create_sp
 @PlantCode VARCHAR(30), @SourceRef NVARCHAR(100), @Description NVARCHAR(400), @Actor VARCHAR(30), @CreateMaintenance BIT=0
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF NOT EXISTS(SELECT 1 FROM MobileCode_SF_Plant WHERE PlantCode=@PlantCode)
 BEGIN SELECT 1 MsgCode,'Unknown plant' MsgDesc; RETURN; END;
 IF NULLIF(TRIM(@SourceRef),'') IS NULL OR NULLIF(TRIM(@Description),'') IS NULL
 BEGIN SELECT 1 MsgCode,'Reference and description required' MsgDesc; RETURN; END;
 BEGIN TRY
 BEGIN TRAN;
 INSERT MobileCode_SF_Case(PlantCode,CaseType,SourceRef,Description,CreatedBy)
 VALUES(@PlantCode,'QUALITY_HOLD',@SourceRef,@Description,@Actor);
 DECLARE @CaseID INT=CONVERT(INT,SCOPE_IDENTITY());
 INSERT MobileCode_SF_CaseEvent(CaseID,EventName,Actor,Notes) VALUES(@CaseID,'QUALITY_HOLD_RAISED',@Actor,@Description);
 INSERT MobileCode_SF_Alert(PlantCode,Severity,Message) VALUES(@PlantCode,'HIGH',CONCAT('Quality hold pending approval: ',@SourceRef));
 IF @CreateMaintenance=1
 BEGIN
  INSERT MobileCode_SF_Case(PlantCode,CaseType,SourceRef,Description,CreatedBy)
  VALUES(@PlantCode,'MAINTENANCE',@SourceRef,CONCAT('Inspection required: ',@Description),@Actor);
  DECLARE @MaintenanceID INT=CONVERT(INT,SCOPE_IDENTITY());
  INSERT MobileCode_SF_CaseEvent(CaseID,EventName,Actor,Notes) VALUES(@MaintenanceID,'INSPECTION_REQUESTED',@Actor,CONCAT('Related quality case ',@CaseID));
 END;
 COMMIT;
 SELECT 0 MsgCode,'Quality hold raised and routed for approval' MsgDesc,@CaseID CaseID;
 END TRY BEGIN CATCH
 IF @@TRANCOUNT>0 ROLLBACK;
 SELECT 1 MsgCode,ERROR_MESSAGE() MsgDesc;
 END CATCH
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Case_Decide_sp
 @CaseID INT,@Decision VARCHAR(12),@Actor VARCHAR(30),@Notes NVARCHAR(400)=NULL
AS
BEGIN
 SET NOCOUNT ON; SET XACT_ABORT ON;
 IF @Decision NOT IN('APPROVE','REJECT','COMPLETE')
 BEGIN SELECT 1 MsgCode,'Invalid decision' MsgDesc; RETURN; END;
 BEGIN TRY
 BEGIN TRAN;
 DECLARE @Status VARCHAR(24),@Type VARCHAR(24);
 SELECT @Status=CaseStatus,@Type=CaseType FROM MobileCode_SF_Case WITH(UPDLOCK,HOLDLOCK) WHERE CaseID=@CaseID;
 IF @Status IS NULL OR (@Decision IN('APPROVE','REJECT') AND @Status<>'PENDING_APPROVAL')
 OR (@Decision='COMPLETE' AND @Status<>'APPROVED')
 BEGIN ROLLBACK; SELECT 1 MsgCode,'Case missing or transition not allowed' MsgDesc; RETURN; END;
 UPDATE MobileCode_SF_Case SET CaseStatus=CASE @Decision WHEN 'APPROVE' THEN 'APPROVED' WHEN 'REJECT' THEN 'REJECTED' ELSE 'COMPLETED' END,
 ApprovedBy=CASE WHEN @Decision IN('APPROVE','REJECT') THEN @Actor ELSE ApprovedBy END,UpdatedOn=SYSUTCDATETIME() WHERE CaseID=@CaseID;
 INSERT MobileCode_SF_CaseEvent(CaseID,EventName,Actor,Notes) VALUES(@CaseID,@Decision,@Actor,@Notes);
 COMMIT; SELECT 0 MsgCode,'Case updated' MsgDesc,@CaseID CaseID;
 END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK; SELECT 1 MsgCode,ERROR_MESSAGE() MsgDesc; END CATCH
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Case_List_sp @PlantCode VARCHAR(30),@CaseType VARCHAR(24)=NULL
AS
BEGIN
 SET NOCOUNT ON;
 SELECT 0 MsgCode,'Cases loaded' MsgDesc;
 SELECT TOP(200) c.CaseID,c.PlantCode,c.CaseType,c.SourceRef,c.Description,c.CaseStatus,c.CreatedBy,c.ApprovedBy,c.CreatedOn
 FROM MobileCode_SF_Case c WHERE c.PlantCode=@PlantCode AND (@CaseType IS NULL OR c.CaseType=@CaseType)
 ORDER BY c.CaseID DESC;
END
GO
CREATE OR ALTER PROCEDURE MobileCode_SF_Operations_KPI_sp @PlantCode VARCHAR(30)
AS
BEGIN
 SET NOCOUNT ON;
 SELECT 0 MsgCode,'Dashboard loaded' MsgDesc;
 SELECT @PlantCode PlantCode, 'Workflow cases' SummaryTitle, 'Quality / Maintenance' SummaryDetails, 'Pending approvals' PendingLabel, 'ACTIVE' StatusLabel, COUNT(*) TotalCases,COALESCE(SUM(CASE WHEN CaseStatus='PENDING_APPROVAL' THEN 1 ELSE 0 END),0) PendingApprovals,
 COALESCE(SUM(CASE WHEN CaseType='QUALITY_HOLD' THEN 1 ELSE 0 END),0) QualityHolds,
 COALESCE(SUM(CASE WHEN CaseType='MAINTENANCE' THEN 1 ELSE 0 END),0) MaintenanceRequests
 FROM MobileCode_SF_Case WHERE PlantCode=@PlantCode;
 SELECT 'PENDING' MetricCode,'Pending approvals' MetricName,'Cases awaiting manager decision' MetricDetail,
 CAST(COUNT(*) AS INT) MetricValue, CASE WHEN COUNT(*)>0 THEN 'WARNING' ELSE 'OK' END MetricStatus
 FROM MobileCode_SF_Case WHERE PlantCode=@PlantCode AND CaseStatus='PENDING_APPROVAL';
 SELECT 'QUALITY' MetricCode,'Quality holds' MetricName,'Quality exception cases' MetricDetail,
 CAST(COUNT(*) AS INT) MetricValue, CASE WHEN COUNT(*)>0 THEN 'ATTENTION' ELSE 'OK' END MetricStatus
 FROM MobileCode_SF_Case WHERE PlantCode=@PlantCode AND CaseType='QUALITY_HOLD';
 SELECT 'MAINTENANCE' MetricCode,'Maintenance requests' MetricName,'Maintenance-related cases' MetricDetail,
 CAST(COUNT(*) AS INT) MetricValue, CASE WHEN COUNT(*)>0 THEN 'ACTIVE' ELSE 'OK' END MetricStatus
 FROM MobileCode_SF_Case WHERE PlantCode=@PlantCode AND CaseType='MAINTENANCE';
END
GO

-- Increment 93: case event history (result set 1 = status; result set 2 = rows)
CREATE OR ALTER PROCEDURE MobileCode_SF_Case_History_sp @CaseID INT
AS
BEGIN
 SET NOCOUNT ON;
 IF @CaseID IS NULL OR @CaseID <= 0 OR NOT EXISTS(SELECT 1 FROM MobileCode_SF_Case WHERE CaseID=@CaseID)
 BEGIN
   SELECT 1 AS MsgCode, 'Enter an existing case ID' AS MsgDesc;
   SELECT TOP (0) EventID,CaseID,EventName,Actor,Notes,EventOn,
     CAST('PENDING' AS VARCHAR(20)) AS EventStatus
   FROM MobileCode_SF_CaseEvent;
   RETURN;
 END;
 SELECT 0 AS MsgCode,'History loaded' AS MsgDesc;
 SELECT TOP (200) EventID,CaseID,EventName,Actor,Notes,EventOn,
   CASE
    WHEN UPPER(EventName) LIKE '%REJECT%' OR UPPER(EventName) LIKE '%CRITICAL%' THEN 'REJECTED'
    WHEN UPPER(EventName) LIKE '%APPROV%' OR UPPER(EventName) LIKE '%COMPLET%' THEN 'APPROVED'
    WHEN UPPER(EventName) LIKE '%MAINTENANCE%' OR UPPER(EventName) LIKE '%INSPECT%' THEN 'IN PROGRESS'
    WHEN UPPER(EventName) LIKE '%HOLD%' THEN 'QUALITY HOLD'
    ELSE 'PENDING APPROVAL'
   END AS EventStatus
 FROM MobileCode_SF_CaseEvent WHERE CaseID=@CaseID ORDER BY EventOn DESC,EventID DESC;
END
GO
