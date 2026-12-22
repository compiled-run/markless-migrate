import type { PageProps } from '@markless/router';
import { Shell } from '../components/shell.tsrx';

export default function NotFound({ url }: PageProps) @{
	<Shell path={url.pathname} words=""><div>404 - Not Found</div></Shell>
}
