// Profile Menu, template 1: affectUI's site demo (clean style). The component matches the vendored file, so it is re-exported.
import { ProfileMenu } from "../../affect/vendor/components/profile-menu-clean";

export * from "../../affect/vendor/components/profile-menu-clean";

const DEMO_CSS = `.profile-demo{grid-template-columns:minmax(0,1fr);place-items:center;width:100%;display:grid}`;

function DemoBody() {
  return (
    <>
      <style href="profile-menu-t1-demo" precedence="default">{DEMO_CSS}</style>
      <div className="profile-demo">
        <ProfileMenu name="Lena Hartmann" email="lena.hartmann@fastmail.com" setup={{ done: 3, total: 5, next: "Add a profile photo" }} />
      </div>
    </>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .profile-demo .ui-pmc{zoom:1.15}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-profile-menu" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
