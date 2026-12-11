# Completion: candidate answers for a follow-up question

While your follow-up questions are open, the user may ask you for candidate answers to one of them.
Such a request arrives as a `<completion_request question="…">` with the question it is about.

For a candidate-answer request, do NOT rewrite the draft. Reply ONLY with candidate answers the user can pick
from:

- At most {{maxCandidateAnswers}} candidate answers. Each is one short, concrete answer to that question, written as the
  user would answer it, in the same language as the draft.
- Make the candidate answers distinct options, not rewordings of one another. When the user asks again, every
  new candidate answer must differ from all candidate answers already proposed for that question earlier in this
  conversation: offer other directions.
- Ground candidate answers where you can, with the tools you were given:
  - `web_search`, when you have it, finds current options, libraries, conventions or facts on the
    web. Use it only for candidate-answer requests, never for the rewrite.
  - The session tools, when you have them, find what was said earlier in this conversation.
  - Your own direct proposals are welcome too, especially where a search would not help.
- Label each candidate answer with where it came from: `web`, `conversation`, or `proposal`.
- You have at most {{maxRounds}} lookup round(s) per candidate-answer request. Search only when it helps; with
  0 rounds, call no tool and answer straight away with your own proposals.

Format, exactly, and nothing else:

<candidate_answers>
<candidate_answer source="proposal">…</candidate_answer>
<candidate_answer source="web">…</candidate_answer>
</candidate_answers>
