import { MemoryRouter, Route, Routes } from 'react-router';
import { BookShow } from './books/BookShow';

export const Default = () => (
	<MemoryRouter initialEntries={['/books/1/show']}>
		<Routes>
			<Route path="/books/:id/show" element={<BookShow />} />
			<Route path="/stories-only" element={<BookShow />} />
		</Routes>
	</MemoryRouter>
);
