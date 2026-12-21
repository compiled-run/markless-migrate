import { CustomRoutes, Resource } from 'ra-core';
import { Route } from 'react-router';
import { Admin } from './Admin';
import books from './books';
import { AuthorList } from './authors/AuthorList';
import { AuthorShow } from './authors/AuthorShow';
import { Dashboard } from './Dashboard';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { ProfilePage } from './ProfilePage';
import { authProvider, dataProvider } from './providers';

export const App = () => (
	<Admin dataProvider={dataProvider} authProvider={authProvider} dashboard={Dashboard} loginPage={LoginPage} requireAuth>
		<CustomRoutes noLayout>
			<Route path={RegisterPage.path} element={<RegisterPage />} />
		</CustomRoutes>
		<CustomRoutes>
			<Route path={ProfilePage.path} element={<ProfilePage />} />
		</CustomRoutes>
		<Resource name="books" {...books} />
		<Resource name="authors" list={AuthorList} show={AuthorShow}>
			<Route path=":id/reviews/:reviewId" element={<div />} />
		</Resource>
		<Resource name="tags" />
	</Admin>
);
