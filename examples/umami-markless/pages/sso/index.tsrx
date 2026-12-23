import { Dots } from '#components/loading.tsrx';
import { arrive } from '#lib/two-factor.ts';

export default function SingleSignOn() @{
	<main style="height:100vh" attach={arrive}><title>Umami</title><Dots /></main>
}
