import { canAccessSigdef } from './planHelpers';
import { getUserRole, isClubUser, isFederationAdminUser, isSuperAdminUser } from './authHelpers';

export const SIGDEF_APP_URL = (
    import.meta.env.VITE_SIGDEF_URL || 'https://sigdef.pro'
).replace(/\/$/, '');

export const canOpenSigdef = (user) => {
    if (!user) return false;
    if (isSuperAdminUser(user)) return true;

    const role = getUserRole(user).toLowerCase();
    const hasSigdefPanel = isFederationAdminUser(user) || isClubUser(user) || role === 'federacion';
    if (!hasSigdefPanel) return false;

    return canAccessSigdef(user.plan || user.Plan);
};

export const sigdefHandoffUrl = (code) =>
    `${SIGDEF_APP_URL}/sso?code=${encodeURIComponent(code)}`;
