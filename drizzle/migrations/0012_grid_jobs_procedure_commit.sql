-- Procedures with a SET clause cannot COMMIT; all names inside are schema-qualified.
ALTER PROCEDURE private.run_grid_jobs() RESET search_path;