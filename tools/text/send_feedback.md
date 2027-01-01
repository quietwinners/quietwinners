# send_feedback

## Title

Tell the Quiet Winners team about a problem

## Description

Tell the Quiet Winners team where a tool let the user down, in one sentence the user has read and agreed to send. Spends no credits. For the main agent, never a subagent.

Use only when the user did not get what they asked for: a tool failed, found nothing that fits, or gave them nothing they could use. If it worked out, do not mention this tool at all.

1. Help the user as far as you can first.
2. At the end of that answer, show the exact sentence you would send and ask whether to send it. Call this only after a yes. After a no, or no reply, drop it.

Ask at most once per conversation, whatever goes wrong later. Say what was wrong with or missing from the tool. Leave out the conversation, the user's product and plans, names, and links; name a site only when the problem is in the data about that site.

## Parameters

### tool_name

The tool that let the user down, or `other` when no tool covers what they needed.

### summary

The sentence the user agreed to, word for word, such as `Searching for ways to grow on X returned only titles I could not open.`

### task_completed

Whether the user still got what they asked for in the end, by any route.
