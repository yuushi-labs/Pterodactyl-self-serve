import './styles.css';
import { lazy } from 'react';
import { definePterodactylExtension } from '@pterodactyl/sdk';

const DashboardSelfServe = lazy(() => import('./components/DashboardSelfServe'));

export default definePterodactylExtension({
    setup({ screens, slots }) {
        screens.register('self-serve', () => import('./screens/SelfServeScreen'));
        screens.register('admin-self-serve', () => import('./screens/AdminSelfServeScreen'));
        // Server list page: a compact bar that opens the self-serve creation form in a dialog.
        slots.register('dashboard.before', DashboardSelfServe);
    },
});
