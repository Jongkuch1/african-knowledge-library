import { Link } from 'react-router';
import { ReportForm } from '../components/common.tsx';

export default function Privacy() {
  return (
    <article className="reading prose">
      <title>Privacy | Maktaba</title>
      <h1>Privacy</h1>
      <p>Maktaba is a free library of African history, books and community knowledge at maktaba-cy3l.onrender.com. You can read all of it without an account. This page says what we keep when you make one. Last changed 22 December 2026.</p>

      <h2 id="account">If you sign up with an email</h2>
      <p>We store the name you type, your email address and a scrambled form of your password that can't be turned back into the password.</p>

      <h2 id="google">If you continue with Google</h2>
      <p>Google sends us your name, your email address, a link to your profile picture and an ID number for your Google account. We keep the name, the email and the ID number, and we don't store the picture. We use them only to log you in and to show your name on pages you add. You can change that name in <Link to="/account">My library</Link>.</p>
      <p>We never see your Google password, and we can't open your mail, files, contacts or calendar. We don't sell what Google sends us, use it for ads or pass it to anyone else.</p>
      <p>The Google button loads from Google only when you open the log in page. Google then learns that your browser asked for it, under <a href="https://policies.google.com/privacy">Google's own privacy policy</a>.</p>

      <h2 id="use">What we keep while you use the library</h2>
      <p>We store the books and pages you save, and what you send in for the library. If an editor publishes it, your name shows on the page. A report you send about a page is stored with your contact details if you choose to give them.</p>
      <p>One cookie keeps you logged in for 30 days. There are no ads, no trackers and no visitor statistics. Our server briefly counts requests from each internet address to stop password guessing.</p>

      <p>Pictures of book covers load straight from Open Library, the Internet Archive and Google Books, so their servers see that your browser asked for a picture. When you press “Read” on a scanned book, the pictures of its pages come from the Internet Archive too. The words come through our server. The <a href="https://archive.org/about/terms">Internet Archive explains what it keeps</a>.</p>

      <h2 id="where">Where it is kept</h2>
      <p>The site and its database run on <a href="https://render.com/privacy">Render</a>, on servers in Frankfurt, Germany. Render keeps its own technical logs of requests.</p>

      <h2 id="delete">Seeing, changing and deleting your data</h2>
      <p>Open <Link to="/account">My library</Link> to see what you saved and sent, change your name or delete your account. Deleting it removes your name, email, Google ID, saved pages and anything not yet published. Pages that are already published stay in the library without your name.</p>
      <p>You can also remove Maktaba from the <a href="https://myaccount.google.com/connections">connections page of your Google account</a>. For anything else, use the form below. You don't need an account.</p>
      <ReportForm />
    </article>
  );
}
