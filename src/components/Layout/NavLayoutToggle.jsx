import { PanelLeft, PanelTop } from 'lucide-react';
import { NAV_LAYOUT_NAVBAR } from '../../utils/navLayout';

const NavLayoutToggle = ({ layout, onChange }) => {
    const toNavbar = layout !== NAV_LAYOUT_NAVBAR;
    const label = toNavbar ? 'Usar barra superior' : 'Usar menú lateral';

    return (
        <button
            type="button"
            className="nav-layout-toggle"
            onClick={() => onChange(toNavbar ? NAV_LAYOUT_NAVBAR : 'sidebar')}
            title={label}
            aria-label={label}
        >
            {toNavbar ? <PanelTop size={16} /> : <PanelLeft size={16} />}
        </button>
    );
};

export default NavLayoutToggle;
