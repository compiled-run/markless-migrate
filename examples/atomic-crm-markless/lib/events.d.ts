// What the parts of the admin say to each other, up the page: `onContactsave` on an element hears `contactsave` of what is in it.
declare global {
	interface GlobalEventHandlersEventMap {
		atomictoast: CustomEvent;
		atomictoastgone: CustomEvent;
		companycheck: CustomEvent;
		companyset: CustomEvent;
		contactadd: CustomEvent;
		contactcheck: CustomEvent;
		contactsave: CustomEvent;
		dealchange: CustomEvent;
		dealcheck: CustomEvent;
		dealdialog: CustomEvent;
		dealleft: CustomEvent;
		dealmove: CustomEvent;
		editorclose: CustomEvent;
		editorsave: CustomEvent;
		filterset: CustomEvent;
		formfill: CustomEvent;
		listsearch: CustomEvent;
		loadmore: CustomEvent;
		mergeclose: CustomEvent;
		noteclose: CustomEvent;
		notecut: CustomEvent;
		notedelete: CustomEvent;
		opencontactedit: CustomEvent;
		opencontactsheet: CustomEvent;
		opennotesheet: CustomEvent;
		openquery: CustomEvent;
		opensearch: CustomEvent;
		opensheet: CustomEvent;
		opentag: CustomEvent;
		opentask: CustomEvent;
		opentasksheet: CustomEvent;
		pagechange: CustomEvent;
		perpagechange: CustomEvent;
		pickererror: CustomEvent;
		picturechange: CustomEvent;
		reopensheet: CustomEvent;
		rowsave: CustomEvent;
		rowsclear: CustomEvent;
		rowsedited: CustomEvent;
		salessave: CustomEvent;
		searchclose: CustomEvent;
		selectchange: CustomEvent;
		selectionload: CustomEvent;
		selectset: CustomEvent;
		sheetclose: CustomEvent;
		suggest: CustomEvent;
		tagsaved: CustomEvent;
		taskdelete: CustomEvent;
		taskedit: CustomEvent;
	}
}
export {};
