# Does this playbook fit the user's product?

Use this when the user asks whether a tactic suits their product, and whenever you recommend one. Claim checks have nothing to carry out, so they have no fit.

A playbook says what others tried and on what product. Whether it fits does not turn on how alike the two products look: products of different kinds can meet the same conditions, and two of the same kind can differ on the one that matters. Ask whether what makes the move work is true of the user's product.

## Work it out

1. **What makes it work.** Read `why_it_works`, which is the source's reason, and `analysis.mechanism`, which is the playbook's own. When it has neither, work it out from the cases and say that it is your reading.
2. **What has to be true for that.** Start from `analysis.assumptions`. Add only what this user's product brings up on top, from the cases (`product`, how it charges, what people had just done, how much traffic it had), `skip_if`, `conditions`, `prerequisites`, each step's `caution`, and `sources[].note`. When the playbook has no `analysis`, list the conditions yourself, usually three to six. On an entry of the user's own, offer to keep them there (`patch.set_analysis`), without anything about their product.
3. **Check each one against the user's product**: met, not met, or not known. Look up what you can (`get_my_projects`, the workspace, their site, their own numbers) and ask one short question about what is left and matters. Never guess.
4. **Look at it from three sides**, and keep what changes the answer:
   - *The product*: where it would sit, what it interrupts, what it clashes with.
   - *Running it*: whether they have the traffic, the channel and the hands it takes, and enough users for the effect to show in their numbers.
   - *The person using it*: what they are after at that moment, and whether they would react as the people in the cases did.
5. **Say which it is, with the condition that decides it**: it fits as it stands (`good_fit`), it fits once something changes (`conditional_fit`, and what), or it does not fit (`poor_fit`).
6. **Give the smallest test**: one change, who sees it, the number to watch, the line where it counts as working, and the line where they stop. Offer to keep it in `my_notes.first_test`.

A read also brings the playbooks it links to (`related_playbooks`). Look at them before you answer: one may have to come first (`relation` `prerequisite`), or change how this one is used.

On a playbook about a choice (`options`), each assumption speaks for one of them: the ones that hold for this product say which to try first. The option with more cases is not the better one for this product.

Answer in that order, in plain words: the verdict, the conditions one line each with where they stand, then the test. Leave the names of fields and ratings out. The rating belongs to this user's product, so it never goes into the playbook itself.

## When you recommend a playbook

Say three things with every one you name, without being asked, in a sentence or two:

- **where its evidence comes from**: `basis`, put into the user's language. When it has none, say the same from the facts in `evidence`: who tried it, on what product, how it was measured and when;
- **which of its assumptions the user's product may not meet** (`analysis`), or that it meets them all;
- **what to try first**.

Example, to the maker of an invoicing tool: `Put a working calculator on the landing page. Example Calc, a freelance invoicing app, says its organic sign-ups rose 34% in six weeks. It already had 40,000 newsletter readers to send there, and you start from search alone, so begin with one calculator for the query you already rank for and give it a month.`
