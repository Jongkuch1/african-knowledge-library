import { Link } from 'react-router';

export default function NotFound() {
  return (
    <>
      <title>Page not found | Maktaba</title>
      <h1>This one isn't on the shelf</h1>
      <p>The page may have moved, or an editor took it down. Search for it above, or start from <Link to="/countries">the list of countries</Link>.</p>
    </>
  );
}
