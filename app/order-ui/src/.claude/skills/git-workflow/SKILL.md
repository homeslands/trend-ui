---
name: git-workflow
description: Trigger when creating commits, writing commit messages, naming branches, preparing PRs, cherry-picking to main, or resolving merge conflicts. Enforces consistent Git conventions so history stays readable and CI stays green.
---

# Git Workflow

**Quy trình đầy đủ: [`docs/git-workflow.md`](../../../../../../docs/git-workflow.md) (ở gốc repo). Đọc file đó trước khi tạo branch, commit, cherry-pick hoặc gỡ xung đột.**
Skill này chỉ là tóm tắt — nếu có chỗ khác nhau, file `docs/git-workflow.md` đúng.

## Tóm tắt bắt buộc

- **Không commit / push / tạo PR / cherry-pick khi người dùng chưa yêu cầu.**
- Không làm việc hay push trực tiếp lên `staging`, `main`, `dev`, `cloud`, `prod-for-staff`; không tạo tag `v*` (đều tự deploy). Không `push --force`, không `--no-verify`.
- Branch làm việc tách từ **`staging`**: `feature/TRE-xxx-fe-<slug>` (FE), `features/TRE-xxx-BE` (BE), `bugs/TRE-xxx-FE-<Slug>` (bug). PR → `staging`.
- Lên **`main`**: tạo `merge/main-<tên branch gốc bỏ tiền tố>` từ `main`, cherry-pick các commit của task, PR → `main`. `staging` và `main` có lịch sử khác nhau — không merge qua lại.
- Message commit:

  ```
  TaskId: TRE-xxx-FE (n) <Tên ticket>

  Type: Development

  Description:
  - <thay đổi, tiếng Anh, ngắn gọn>
  ```

  `(n)` tăng dần theo từng commit của task (`git log --all --oneline --grep="TaskId: TRE-xxx"`), tên ticket giữ nguyên, `Type` là `Development` hoặc `Bugfix`.
- Trước khi commit: `npm run build && npm run test` (build không chạy test).
- Gỡ xung đột: đọc cả hai phía, xem phía `main` khác gì (`git diff <parent> HEAD -- <file>`), không chọn một phía cho nhanh; chạy lại kiểm tra trên branch `merge/main-…`.
