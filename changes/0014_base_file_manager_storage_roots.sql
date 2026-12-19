-- File Manager — named workspace roots (control plane).
-- requires: dbo.base_file_manager_storage_roots
IF OBJECT_ID(N'dbo.base_file_manager_storage_roots', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.base_file_manager_storage_roots (
    id CHAR(36) NOT NULL CONSTRAINT PK_base_file_manager_storage_roots PRIMARY KEY,
    slug NVARCHAR(64) NOT NULL,
    label NVARCHAR(255) NOT NULL,
    relative_path NVARCHAR(1024) NOT NULL,
    sort_order INT NOT NULL CONSTRAINT DF_base_file_manager_storage_roots_sort_order DEFAULT (0),
    enabled BIT NOT NULL CONSTRAINT DF_base_file_manager_storage_roots_enabled DEFAULT (1),
    note NVARCHAR(1024) NULL,
    created_at DATETIME2(3) NOT NULL CONSTRAINT DF_base_file_manager_storage_roots_created_at DEFAULT (SYSUTCDATETIME()),
    updated_at DATETIME2(3) NOT NULL CONSTRAINT DF_base_file_manager_storage_roots_updated_at DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT UQ_base_file_manager_storage_roots_slug UNIQUE (slug)
  );
END;