import './styles.css';
import { definePterodactylExtension } from '@pterodactyl/sdk';

export default definePterodactylExtension({
    setup({ screens }) {
        screens.register('self-serve', () => import('./screens/SelfServeScreen'));
        screens.register('admin-self-serve', () => import('./screens/AdminSelfServeScreen'));
    },
});
