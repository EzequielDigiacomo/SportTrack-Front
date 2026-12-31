import { STORAGE_KEYS } from './constants';

export const NAV_LAYOUT_SIDEBAR = 'sidebar';
export const NAV_LAYOUT_NAVBAR = 'navbar';

export const readNavLayout = () => {
    try {
        return localStorage.getItem(STORAGE_KEYS.NAV_LAYOUT) === NAV_LAYOUT_NAVBAR
            ? NAV_LAYOUT_NAVBAR
            : NAV_LAYOUT_SIDEBAR;
    } catch {
        return NAV_LAYOUT_SIDEBAR;
    }
};

export const saveNavLayout = (layout) => {
    try {
        localStorage.setItem(STORAGE_KEYS.NAV_LAYOUT, layout);
    } catch {
        /* ignore */
    }
};
