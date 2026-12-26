function checkPs3SaveTicketAccess(ticket, user, policy) {
  if (!ticket || ticket.systemId !== 'ps3') return null;
  if (!user || user.id !== ticket.userId || user.status !== 'active' || user.mustChangePassword) {
    return { status: 401, code: 'SAVE_SYNC_ACCOUNT_INACTIVE', error: 'PS3 save account access is no longer active' };
  }
  if (!policy?.enabled) {
    return { status: 409, code: 'SAVE_SYNC_DISABLED', error: 'Cloud saves are disabled for this account' };
  }
  return null;
}

module.exports = { checkPs3SaveTicketAccess };
