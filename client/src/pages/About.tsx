import { Link } from 'react-router';

export default function About() {
  return (
    <article className="reading prose">
      <title>About and sources | Maktaba</title>
      <h1>About this library</h1>
      <p>Maktaba puts African history, books and community knowledge in one place that's free to read. It starts small. Every country has a page, but a thin one, and it grows when people who know more add to it.</p>

      <h2 id="sources">Where the facts come from</h2>
      <p>Each page lists its sources at the bottom. Country facts mostly come from Wikipedia, which is a good place to start and a weak place to stop, so follow the links before you quote anything in school or at work. Community knowledge pages use UNESCO and FAO records where those exist. The map outlines come from Natural Earth.</p>
      <p>Found a mistake? Every page has a report form at the bottom, and you don't need an account to use it.</p>

      <h2 id="books">Books and copyright</h2>
      <p>We only put a full book on this site when it's out of copyright or its licence allows it. For the rest we link to a legal copy, or tell you to ask a library or bookshop. Some old books about Africa were written by colonial officers and missionaries, and their language can be racist. We keep a few because they hold records you can't get elsewhere, and each one starts with a note.</p>

      <h2 id="community-knowledge">Community knowledge</h2>
      <p>Knowledge belongs to the people who made it. Each page names the community and, where we know, the people who keep it alive. Contributors must confirm that the community agreed to share it. We don't publish sacred, secret or restricted knowledge, and medicine pages describe history. They aren't health advice.</p>
      <p>If you speak for a community and want something changed or taken down, use the report form on that page. An editor can hide it while you talk.</p>

      <h2 id="western-sahara">Which countries are here</h2>
      <p>We list the 54 African countries that are members of the United Nations and group them the way the African Union does. The African Union also counts the Sahrawi Arab Democratic Republic as a member. Morocco controls most of that territory, Western Sahara, and the United Nations lists it as non-self-governing. We show it in grey on the map because the question isn't settled.</p>

      <h2 id="privacy">Your data</h2>
      <p>We store your name, email and a scrambled password if you make an account, plus what you save and send. There are no ads and no trackers. You can delete the account yourself in <Link to="/account">My library</Link>.</p>
    </article>
  );
}
