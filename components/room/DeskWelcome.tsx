import Image from "next/image";
import { site } from "@/content/site";
import styles from "./DeskWelcome.module.css";

export function DeskWelcome() {
  return (
    <section className={styles.screen} aria-labelledby="desk-welcome-name" data-desk-welcome>
      <div className={styles.profile}>
        <Image className={styles.avatar} src="/images/avatar.jpg" alt="" width={120} height={120} />
        <div>
          <p className={styles.eyebrow}>Local workspace</p>
          <h2 className={styles.name} id="desk-welcome-name">{site.fullName}</h2>
        </div>
        <p className={styles.status}><span aria-hidden="true" /> Desktop ready</p>
      </div>
    </section>
  );
}
