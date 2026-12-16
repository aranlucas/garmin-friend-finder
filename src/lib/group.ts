// Until private groups exist (ROADMAP.md), the allowlist is the one group: its members can sign in
// and see each other's devices. Entries are numeric GitHub user IDs, not logins, because a renamed
// login can be claimed by another account.
export function groupMemberIds(): string[] {
  return (process.env.ALLOWED_GITHUB_USER_IDS ?? "").split(/[\s,]+/).filter((id) => id.length > 0);
}

export function isGroupMember(githubUserId: string | undefined): githubUserId is string {
  return githubUserId !== undefined && groupMemberIds().includes(githubUserId);
}
