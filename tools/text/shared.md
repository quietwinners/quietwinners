# Shared parameters

## site

Target website hostname, such as example.com. Any scheme or path is stripped by the server; use the normalized hostname returned by the server in later calls.

## cursor

Opaque `next_cursor` token from the previous response. Pass it unchanged to fetch the next page; omit it on the first call.

## limit

Maximum number of items to return per page. Defaults and maximums vary by tool; omit to use the tool default.

## host

Target website hostname, such as example.com. Any scheme or path is stripped by the server before matching or looking up records.

## action

Operation to perform. Allowed values vary by tool; check each tool's description for the supported actions.

## plan_id

Plan id returned by `confirm_teardown_plan`. Pass it to every tool call made for that plan.

## project_id

Optional project id returned by `get_my_projects` or `save_my_project` to scope the request to one project.

## include_archived

When true, include soft-archived items in the returned list. Defaults to false.

## archived

Set true to soft-archive an existing record, or false to restore an archived record. Soft-archiving preserves history and never hard-deletes data.
