# buy_playbooks

## Title

Unlock official founder playbooks with credits

## Description

Unlock 1 to 5 locked official Quiet Winners founder playbooks for this account using credits (20 credits each), with the `confirm_code` from `get_playbook` (valid for 10 minutes). Once unlocked, each playbook's summary, card, and full text stay readable in both AI and the web app, including after a membership ends.

Never call this without the user's explicit approval to spend credits. First tell the user the exact playbook titles, the total `price_credits`, and their `balance_credits`, and wait for a clear yes. Asking you to find playbooks, answer a growth question, or recommend tactics is never approval to spend credits.

A `confirm_code` is bound to this account, the exact `playbook_ids` quoted, and the total price; if it expires or the selection changes, call `get_playbook` again for a fresh quote and code. Playbooks already unlocked, open samples, or read on a Pro or Max membership cost 0 credits. Repeating the same `confirm_code` is idempotent and never double-charges. Afterward, call `get_playbook` to read the unlocked playbooks.

## Parameters

### playbook_ids

1 to 5 official playbook ids matching the `confirm_code` from `get_playbook`.

### confirm_code

Short-lived confirmation code from `get_playbook`'s `MEMBERSHIP_REQUIRED` error data for these exact `playbook_ids`. On `CONFIRM_CODE_INVALID`, call `get_playbook` again for a fresh code.

### language

The user's language as a BCP 47 tag (such as zh-Hans) for returned titles and links.
