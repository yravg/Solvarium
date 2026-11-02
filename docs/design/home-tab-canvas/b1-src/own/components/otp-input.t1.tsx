// OTP Input, template 1: affectUI's OTP Input (clean style) with the site's demo.
// The component matches the vendored one, so it is re-exported; Demo is the site's preview: an email check that
// types a wrong code, shakes, then types the right one and verifies, until you touch it.
import { useEffect, useRef, useState } from "react";
import { OtpInput, type OtpStatus } from "../../affect/vendor/components/otp-input-clean";

export * from "../../affect/vendor/components/otp-input-clean";

const DEMO_CSS = `.otp-demo{grid-template-columns:minmax(0,400px);place-content:center;width:100%;display:grid}.otp-democ{box-sizing:border-box;-webkit-font-smoothing:antialiased;background:#fff;border-radius:10px;min-width:0;font-family:Inter,InterVariable,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;overflow:hidden;box-shadow:0 0 0 .5px #0000000f,0 1px 1px -1px #0000001a,0 1px 2px #0000000d}.otp-democ__body{text-align:center;justify-items:center;padding:28px 24px 20px;display:grid}.otp-democ__icon{color:#00000072;background:#fff;border-radius:8px;place-items:center;width:36px;height:36px;margin-bottom:12px;display:grid;box-shadow:0 0 0 .5px #0000000f,0 1px 1px -1px #0000001a,0 1px 2px #0000000d}.otp-democ__icon svg{fill:none;stroke:currentColor;stroke-width:1.1px;stroke-linecap:round;stroke-linejoin:round;width:16px;height:16px}.otp-democ__title{color:#000;margin:0;font-size:15px;font-weight:500;line-height:24px}.otp-democ__text{color:#0000009c;overflow-wrap:anywhere;margin:2px 0 20px;font-size:13px;line-height:20px}.otp-democ__text strong{color:#000000e0;font-weight:500}.otp-democ__hint{text-align:center;color:#00000073;border-top:.5px solid #0000000f;margin:0;padding:10px 16px;font-size:12px;line-height:16px}.otp-democ__hint span{font-variant-numeric:tabular-nums;color:#000000e0}:where(.dark,[data-theme=dark]) .otp-democ,:where(.dark,[data-theme=dark]) .otp-democ__icon{background:#1c1c1e;box-shadow:0 0 0 .5px #ffffff1a,0 1px 2px #0006}:where(.dark,[data-theme=dark]) .otp-democ__icon{color:#ffffff80}:where(.dark,[data-theme=dark]) .otp-democ__title{color:#fff}:where(.dark,[data-theme=dark]) .otp-democ__text{color:#ffffff9e}:where(.dark,[data-theme=dark]) .otp-democ__text strong,:where(.dark,[data-theme=dark]) .otp-democ__hint span{color:#ffffffe6}:where(.dark,[data-theme=dark]) .otp-democ__hint{color:#ffffff75;border-top-color:#ffffff14}@media (width<=420px){.otp-democ__body{padding:24px 12px 20px}}`;

const RIGHT = "482913";
const WRONG = "481973";
const triesLeft = (n: number) => (n > 0 ? `That code didn't work. ${n} ${n === 1 ? "try" : "tries"} left.` : "That code didn't work. Request a new code.");

export function Demo() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<OtpStatus>("idle");
  const [tries, setTries] = useState(3);
  const timers = useRef<number[]>([]);
  const autoplay = useRef(true);
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const verify = (c: string) => {
    setStatus("verifying");
    later(1000, () => {
      if (c === RIGHT) {
        setStatus("success");
        later(3200, () => {
          setCode("");
          setStatus("idle");
          setTries(3);
        });
      } else {
        setTries((n) => Math.max(0, n - 1));
        setStatus("error");
      }
    });
  };

  // Types the wrong code, then the right one
  useEffect(() => {
    let t = 700;
    const type = (c: string) => {
      for (let i = 1; i <= c.length; i++) {
        const part = c.slice(0, i);
        later(t, () => setCode(part));
        t += 150;
      }
    };
    type(WRONG);
    later(t + 150, () => verify(WRONG));
    t += 2850;
    later(t, () => setStatus("idle"));
    type(RIGHT);
    later(t + 150, () => {
      autoplay.current = false;
      verify(RIGHT);
    });
    return clear;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const takeOver = () => {
    if (!autoplay.current) return;
    autoplay.current = false;
    clear();
    setCode("");
    setStatus("idle");
  };

  return (
    <div className="otp-demo" onPointerDownCapture={takeOver} onKeyDownCapture={takeOver} onFocusCapture={takeOver}>
      <style href="otp-input-t1-demo" precedence="default">
        {DEMO_CSS}
      </style>
      <div className="otp-democ">
        <div className="otp-democ__body">
          <span className="otp-democ__icon" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <rect x="1.75" y="3.25" width="12.5" height="9.5" rx="2" />
              <path d="M2.5 4.75l5.5 4 5.5-4" />
            </svg>
          </span>
          <h3 className="otp-democ__title">Check your email</h3>
          <p className="otp-democ__text">
            We sent a code to <strong>maya@acme.com</strong>
          </p>
          <OtpInput
            className="otp-demo__otp"
            separator
            align="center"
            value={code}
            status={status}
            errorMessage={triesLeft(tries)}
            onChange={(c) => {
              setCode(c);
              if (status === "error" && c) setStatus("idle");
            }}
            onComplete={verify}
            onResend={() => setTries(3)}
            resendIn={30}
          />
        </div>
        <p className="otp-democ__hint">
          Demo code: <span>482{" "}913</span>
        </p>
      </div>
    </div>
  );
}
