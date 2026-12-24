# prepare_evidence_upload

## Title

Get upload links for screenshots

## Description

Get one-time links to add screenshots from your hands-on test to the user's private Quiet Winners report. Use it only for screens the server cannot capture itself: input turning into output, a result page, a paywall that popped up, or the workspace after sign-in. Set `screenshot` true in `record_findings` for a public page instead. Costs no credits.

**Capture only the core feature area. Never upload nudity or sexual content, email addresses, billing details, card numbers, API keys, personal settings, or other people's data.**

Each link takes one PNG, JPEG, or WebP file up to 2 MB, works once, and expires after 10 minutes. A call takes up to 4 images and a plan up to 6. Send each file with one command:
`curl -sS -X PUT -H "Content-Type: image/png" --data-binary @shot.png "<upload_url>"`

The command prints the `evidence_id` of the stored image. Cite it in `record_findings`, and in the `refs` of a `screenshot` figure in `save_teardown_report`. If a sandbox blocks the command or the user declines it, continue with the written steps: the teardown works without images.

Example:
```json
{"plan_id":"plan_123","items":[{"ref":"paywall","url":"https://example.com/app/export","content_type":"image/png","caption":"Paywall shown when exporting the third file","logged_in":true}]}
```

## Local description

Get one-time links to add screenshots from your hands-on test to a report on this self-hosted Quiet Winners server. The server takes no screenshots itself, so this is how the homepage, input turning into output, a paywall that popped up, or the workspace after sign-in get into the report. Images are stored on this machine only.

**Capture only the core feature area. Never upload nudity or sexual content, email addresses, billing details, card numbers, API keys, personal settings, or other people's data.**

Each link takes one PNG, JPEG, or WebP file up to 2 MB, works once, and expires after 10 minutes. A call takes up to 4 images and a plan up to 6. Send each file with one command:
`curl -sS -X PUT -H "Content-Type: image/png" --data-binary @shot.png "<upload_url>"`

The command prints the `evidence_id` of the stored image. Cite it in `record_findings`, and in the `refs` of a `screenshot` figure in `save_teardown_report`. If a sandbox blocks the command or the user declines it, continue with the written steps: the teardown works without images.

Example:
```json
{"plan_id":"plan_123","items":[{"ref":"result","url":"https://example.com/app/result","content_type":"image/png","caption":"Result page after pasting a six-ingredient recipe","logged_in":false}]}
```

## Parameters

### items

The images to upload, up to 4 per call and 6 per plan. Pick the ones a reader learns most from.

### items[].ref

Temporary id unique within this call (such as paywall); must not start with lowercase "e". The link and the upload's answer repeat it.

### items[].url

Address of the page the image shows. The server keeps only the site and the path, since the rest can hold a session. When the path itself holds a code or an email address, give the page above it.

### items[].content_type

The file's real format. It must match both the file and the Content-Type header of the upload.

### items[].caption

One line telling the reader what the image shows, in the report's language (up to 160 characters). It is printed under the image.

### items[].logged_in

True when the screen only shows after signing in to the site, false when anyone can open it. The report tells readers which it was, so always say.
