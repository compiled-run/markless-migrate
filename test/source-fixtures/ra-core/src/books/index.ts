import React from 'react';
import { BookCreate } from './BookCreate';
import { BookEdit } from './BookEdit';
import { BookShow } from './BookShow';

const BookList = React.lazy(() => import('./BookList'));

export default {
	list: BookList,
	create: BookCreate,
	edit: BookEdit,
	show: BookShow,
};
