import Image from "next/image";
import SignIn from "@/components/sign-in";
import trailCover from "../../docs/images/readme-cover.png";

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
      <header className="grid items-end gap-6 md:grid-cols-2 md:gap-12">
        <h1 className="max-w-xl text-5xl leading-none font-bold tracking-tight text-balance sm:text-7xl">
          Garmin Friend Finder
        </h1>
        <div className="flex flex-col items-start gap-5">
          <p className="max-w-lg text-lg leading-relaxed text-pretty text-muted-foreground">
            See where your group last shared a location. Sign in with GitHub to open the map and
            check each friend’s saved coordinates.
          </p>
          <SignIn />
        </div>
      </header>
      <Image
        src={trailCover}
        alt="Illustration of hikers sharing positions around an alpine lake"
        sizes="(min-width: 1152px) 1088px, 100vw"
        preload
        className="my-8 h-52 w-full rounded-lg object-cover sm:my-12 sm:h-auto"
      />
      <section className="grid gap-4 border-bs pbs-6 md:grid-cols-2 md:gap-12">
        <h2 className="text-2xl font-semibold tracking-tight">Reading the map</h2>
        <p className="max-w-lg leading-relaxed text-muted-foreground">
          Each pin marks a saved position. Select a pin to see the friend’s short name, or read
          their latitude and longitude in the list below the map. Refresh the dashboard to see newly
          shared positions.
        </p>
      </section>
    </div>
  );
}
