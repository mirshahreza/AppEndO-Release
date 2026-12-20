-- Optional: create isolated control-plane databases for release-cut clone lines.
-- Run in SSMS or: sqlcmd -S localhost\SQL2025 -E -i ensure-clone-databases.sqlserver.sql
IF DB_ID(N'AppEndORelease') IS NULL
  CREATE DATABASE [AppEndORelease];
GO
IF DB_ID(N'AppEndOVerticalProduct') IS NULL
  CREATE DATABASE [AppEndOVerticalProduct];
GO
