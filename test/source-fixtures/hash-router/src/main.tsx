import { createHashRouter } from 'react-router';

export const router = createHashRouter([
	{ path: '/', element: <h1>Front page</h1> },
	{ path: '/about', element: <h1>About us</h1> },
	{ path: '/item/:id', element: <h1>Item</h1> },
	{ path: '/contact', element: <h1>Write to us</h1> },
]);
