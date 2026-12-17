V9 project SQL mapping — implementation increment
1. Deploy database/tables/210_MobileCode_ProjectSqlObjectMap.sql then database/sps/210_MobileCode_ProjectSqlObjectMap_sp.sql. Verify table name MobileCode_GatewayOperation matches your database.
2. Restart backend and Studio. Project Manager > Data Sources > choose assigned project > map a registered operation.
3. API execution now REQUIRES projectId and authenticated project membership; existing preview clients must be updated to pass projectId. Anonymous generated-app execution is intentionally denied pending signed project identity implementation.
4. This increment maps existing registered gateway operations; direct PM registration/discovery of new SQL procedures, action-designer filtering, and deployment snapshot integration are NOT yet implemented.
5. Live SQL/browser tests not performed. Keep a backup of your existing source.
