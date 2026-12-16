// Until private groups exist, all allowlisted subjects share one group.
export function groupMemberIds(): string[] {
  return (process.env.ALLOWED_USER_SUBS ?? "").split(/[\s,]+/).filter((id) => id.length > 0);
}

export function isGroupMember(subject: string | undefined): subject is string {
  return subject !== undefined && groupMemberIds().includes(subject);
}
