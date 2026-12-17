/* RNLCS V9 CONSOLIDATED BASE: 99_MobileCode_Base_DeleteStudio.sql - DELETE Studio database objects
   Removes EVERYTHING the Studio scripts create (01 Tables, 02 Stored procedures, 03 Component seed):
   all MobileCode_ stored procedures, functions, views and tables - with ALL their data (users, projects, screens,
   designs, versions, component library, audit log, SQL connections, REST API endpoints and credentials ...). This cannot be undone.

   Only objects whose name starts with "MobileCode_" are touched. Business tables in the same database
   (for example the demo's MobileCodeSample_ tables, or your own tables) are NOT removed.

   How to run (SSMS, on the Studio database):
     1. Take a backup first.
     2. Run as is: PREVIEW only - lists what would be deleted, deletes nothing.
     3. To delete: set @Confirm = N'DELETE STUDIO' below and run again.
   Hand-written. Finds the objects by name, so it also covers objects added after this script was written. */
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @Confirm NVARCHAR(20) = N'';   -- N'DELETE STUDIO' to delete

DECLARE @Objects TABLE (Seq INT IDENTITY(1,1), ObjectType NVARCHAR(20), SchemaName SYSNAME, ObjectName SYSNAME, DropSql NVARCHAR(MAX));

/* 1. Foreign keys on Studio tables (dropped first so tables can go in any order). */
INSERT INTO @Objects (ObjectType, SchemaName, ObjectName, DropSql)
SELECT N'Foreign key', s.name, fk.name,
       N'ALTER TABLE ' + QUOTENAME(s.name) + N'.' + QUOTENAME(t.name) + N' DROP CONSTRAINT ' + QUOTENAME(fk.name) + N';'
FROM sys.foreign_keys fk
INNER JOIN sys.tables t ON t.object_id = fk.parent_object_id
INNER JOIN sys.schemas s ON s.schema_id = t.schema_id
WHERE t.name LIKE N'MobileCode[_]%';

/* 2. Stored procedures, 3. functions, 4. views, 5. tables. */
INSERT INTO @Objects (ObjectType, SchemaName, ObjectName, DropSql)
SELECT x.ObjectType, s.name, o.name,
       N'DROP ' + x.DropKind + N' ' + QUOTENAME(s.name) + N'.' + QUOTENAME(o.name) + N';'
FROM sys.objects o
INNER JOIN sys.schemas s ON s.schema_id = o.schema_id
INNER JOIN (VALUES (N'P',  N'Procedure', N'PROCEDURE', 2),
                   (N'FN', N'Function',  N'FUNCTION',  3),
                   (N'IF', N'Function',  N'FUNCTION',  3),
                   (N'TF', N'Function',  N'FUNCTION',  3),
                   (N'V',  N'View',      N'VIEW',      4),
                   (N'U',  N'Table',     N'TABLE',     5)) x(TypeCode, ObjectType, DropKind, SortOrder)
        ON o.type = x.TypeCode COLLATE DATABASE_DEFAULT
WHERE o.name LIKE N'MobileCode[_]%' AND o.is_ms_shipped = 0
ORDER BY x.SortOrder, o.name;

SELECT ObjectType, COUNT(*) AS ObjectCount FROM @Objects GROUP BY ObjectType ORDER BY MIN(Seq);
SELECT Seq, ObjectType, SchemaName + N'.' + ObjectName AS ObjectName FROM @Objects ORDER BY Seq;

IF @Confirm <> N'DELETE STUDIO'
BEGIN
    PRINT N'PREVIEW ONLY - nothing was deleted. Set @Confirm = N''DELETE STUDIO'' to delete the objects listed.';
    RETURN;
END;

DECLARE @Seq INT = 1, @Max INT = (SELECT MAX(Seq) FROM @Objects), @Sql NVARCHAR(MAX);
BEGIN TRANSACTION;
WHILE @Seq <= ISNULL(@Max, 0)
BEGIN
    SELECT @Sql = DropSql FROM @Objects WHERE Seq = @Seq;
    EXEC sys.sp_executesql @Sql;
    SET @Seq += 1;
END;
COMMIT TRANSACTION;

SELECT COUNT(*) AS RemainingStudioObjects
FROM sys.objects
WHERE name LIKE N'MobileCode[_]%' AND type IN (N'P', N'FN', N'IF', N'TF', N'V', N'U');
PRINT N'Studio objects deleted. Run 01, 02 and 03 to install again.';
