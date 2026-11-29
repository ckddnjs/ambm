# AGENTS.md — Codex/GPT용 안내

**작업 전에 반드시 `CLAUDE.md`를 읽고 그대로 따를 것.** 규칙의 원본은 CLAUDE.md 하나다. 규칙을 여기에 복사하지 말 것(둘이 어긋난다).

Codex에만 해당하는 약속:
- 이 레포는 hsdTV와 **다른 깃허브 계정**이다. author `ckddnjs <ckddnjskorea@gmail.com>`(레포 로컬 설정)을 커밋 전에 확인한다.
- Supabase는 MCP **`supabase-ambm`**(ref `wkclmrbdsinvliaaqjol`). `supabase` MCP는 hsdTV용이라 쓰면 안 된다.
- 별도 작업 폴더(worktree)가 없다. Claude Code가 같은 폴더를 고치고 있을 수 있으니 시작할 때 `git status`·`git fetch`로 남의 미완료 변경과 behind 여부를 확인하고 덮어쓰지 않는다.
- 레포 밖 작업 환경(MCP 연결, 원격 MCP 서버, 검증 방법, 함정)은 ai-memory `default/ckddnjs-ambm`의 `procedures/ambm-work-environment.md`에 있다.
- 끝나면 바꾼 파일 목록·이유·검증 결과·push 여부(커밋 해시)를 남긴다.
