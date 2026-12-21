import { matchPath, useLocation } from 'react-router';

// The list shows the import dialog over itself at /books/import.
export default function BookList() {
	const location = useLocation();
	const importing = matchPath('/books/import', location.pathname);
	return <ul data-importing={!!importing} />;
}
