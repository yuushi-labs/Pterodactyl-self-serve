import './styles.css';
import { lazy } from 'react';
import { definePterodactylExtension } from '@pterodactyl/sdk';
import { installYuushiLabsFooter } from './lib/footer';

const DashboardSelfServe = lazy(() => import('./components/DashboardSelfServe'));

export default definePterodactylExtension({
    setup({ screens, slots }) {
        // Every page (signed in and signed out): coordinate with the other Yuushi-Labs
        // extensions and add the "Yuushi-Labs 2026" line under the panel copyright once.
        installYuushiLabsFooter();

        screens.register('self-serve', () => import('./screens/SelfServeScreen'));
        screens.register('admin-self-serve', () => import('./screens/AdminSelfServeScreen'));
        // Server list page: a compact bar that opens the self-serve creation form in a dialog.
        slots.register('dashboard.before', DashboardSelfServe);
    },
});
