import { type RouteConfig } from '@react-router/dev/routes';
import { autoRoutes } from 'react-router-auto-routes';

export default autoRoutes({
	ignoredRouteFiles: ['.*', '**/*.css', '**/*.test.{js,jsx,ts,tsx}', '**/__*.*', '**/*.server.*', '**/*.client.*'],
}) satisfies RouteConfig;
