# Shared parameters

## site

Target website hostname, such as example.com. The server strips any scheme or path; reuse the normalized hostname returned by the server.

## cursor

Opaque `next_cursor` token from the previous call. Pass it unchanged for the next page; omit on the first call.

## limit

Maximum items to return per page. Defaults and caps vary by tool; omit for the default.

## action

Operation to run. Supported values vary by tool; see the tool description.

## plan_id

Plan id returned by `confirm_teardown_plan`. Pass it on every call for that plan.

## project_id

Optional project id from `get_my_projects` or `save_my_project` to scope the call to one project.

## include_archived

When true, include archived items in the returned list. Defaults to false.

## archived

Set true to archive an existing record, or false to restore it. Archiving preserves history and never deletes data permanently.
