import { MemoryRouter, Route, Routes } from 'react-router';
import { LoginPage } from './LoginPage';

export const renderLogin = () => (
	<MemoryRouter initialEntries={['/sign-in-test']}>
		<Routes>
			<Route path="/sign-in-test" element={<LoginPage />} />
		</Routes>
	</MemoryRouter>
);
