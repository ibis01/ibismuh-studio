// Exact reviewed dependency lock ancestry for merged PR #206 only.
// Previous J5 lock and current #206 raw bytes are both pinned. This is not a
// general dependency-compatibility exemption; any subsequent change refuses.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const sha=(s:string)=>createHash("sha256").update(s,"utf8").digest("hex");
const blob=(s:string)=>{const bytes=Buffer.from(s,"utf8");return createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");};
export const SL02_DEP206_SHA256="97e1186365cf3d76ad15767a9a6ae42bd3755e6ba437cfe4190d9dad6e4b825e";
const reviewedBlob="13c8b7e98cc87448519da633ea53a64bd7668f43";
export const PRE_DEP206_J5_SHA256="7a1226eec7453ae606f7c42a1a064f6644cf7cff1559e4e7af48313512665f18";
const previousBlob="13dd918b019734410d20385eaa1a021da4263117";
type Entry={path:string;reviewedSha256:string;priorFields:Record<string,unknown>;remove:string[]};
const changes:readonly Entry[]=[
  {
    "path": "",
    "reviewedSha256": "1f3a645cac99ac586ae807dcc46cbee7a1edbb9134990ff8b4bebbe90eb9b614",
    "priorFields": {
      "dependencies": {
        "@dnd-kit/core": "^6.3.1",
        "@dnd-kit/sortable": "^10.0.0",
        "@dnd-kit/utilities": "^3.2.2",
        "@hookform/resolvers": "^7.0.22",
        "@prisma/adapter-better-sqlite3": "^7.10.1",
        "@prisma/adapter-pg": "^7.10.1",
        "@prisma/client": "^7.10.1",
        "@radix-ui/react-accordion": "^1.3.6",
        "@radix-ui/react-alert-dialog": "^1.2.6",
        "@radix-ui/react-aspect-ratio": "^1.2.4",
        "@radix-ui/react-avatar": "^1.3.5",
        "@radix-ui/react-checkbox": "^1.4.6",
        "@radix-ui/react-collapsible": "^1.1.11",
        "@radix-ui/react-context-menu": "^2.5.1",
        "@radix-ui/react-dialog": "^1.1.14",
        "@radix-ui/react-dropdown-menu": "^2.3.1",
        "@radix-ui/react-hover-card": "^1.3.1",
        "@radix-ui/react-label": "^2.1.21",
        "@radix-ui/react-menubar": "^1.3.1",
        "@radix-ui/react-navigation-menu": "^1.4.6",
        "@radix-ui/react-popover": "^1.4.1",
        "@radix-ui/react-progress": "^1.2.5",
        "@radix-ui/react-radio-group": "^1.5.6",
        "@radix-ui/react-scroll-area": "^1.4.5",
        "@radix-ui/react-select": "^2.5.1",
        "@radix-ui/react-separator": "^1.2.4",
        "@radix-ui/react-slider": "^1.7.1",
        "@radix-ui/react-slot": "^1.5.4",
        "@radix-ui/react-switch": "^1.4.6",
        "@radix-ui/react-tabs": "^1.2.6",
        "@radix-ui/react-toast": "^1.3.6",
        "@radix-ui/react-toggle": "^1.2.5",
        "@radix-ui/react-toggle-group": "^1.2.6",
        "@radix-ui/react-tooltip": "^1.5.1",
        "@reactuses/core": "^6.7.0",
        "@resvg/resvg-js": "^2.6.2",
        "@tanstack/react-query": "^5.108.8",
        "@tanstack/react-table": "^9.3.1",
        "@types/ws": "^8.18.2",
        "class-variance-authority": "^0.7.1",
        "clsx": "^2.1.1",
        "cmdk": "^1.1.1",
        "date-fns": "^4.1.0",
        "embla-carousel-react": "^8.6.0",
        "groq-sdk": "1.6.0",
        "heic-convert": "^2.1.0",
        "input-otp": "^1.4.2",
        "lucide-react": "^1.94.0",
        "next": "^16.5.3",
        "next-auth": "^4.24.11",
        "next-intl": "^4.17.4",
        "next-themes": "^0.4.6",
        "playwright": "1.66.1",
        "react": "^19.0.0",
        "react-dom": "^19.0.0",
        "react-hook-form": "^7.93.0",
        "react-markdown": "^10.1.0",
        "react-resizable-panels": "^4.27.5",
        "recharts": "^3.11.1",
        "sharp": "^0.35.5",
        "sonner": "^2.0.6",
        "tailwind-merge": "^3.7.1",
        "tailwindcss-animate": "^1.0.7",
        "three": "^0.187.0",
        "undici": "^8.14.1",
        "uuid": "^14.0.3",
        "vaul": "^1.1.2",
        "ws": "^8.23.3",
        "z-ai-web-dev-sdk": "^0.0.18",
        "zod": "^4.0.2",
        "zustand": "^5.1.0"
      },
      "devDependencies": {
        "@playwright/test": "^1.66.1",
        "@tailwindcss/postcss": "^4",
        "@types/node": "^26.6.12",
        "@types/react": "^19",
        "@types/react-dom": "^19",
        "@types/three": "^0.187.0",
        "c8": "^12.0.0",
        "embedded-postgres": "^19.0.0-beta.20",
        "eslint": "^10.17.0",
        "eslint-config-next": "^16.5.3",
        "prisma": "^7.10.1",
        "tailwindcss": "^4",
        "tsx": "^4.23.16",
        "tw-animate-css": "^1.5.0",
        "typescript": "^5.9.3"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@dimforge/rapier3d-compat",
    "reviewedSha256": "7eaa30e056637ad7670599991af22c5feb15befd57f45f238a1da6b683bdf9fa",
    "priorFields": {
      "version": "0.12.0",
      "resolved": "https://registry.npmjs.org/@dimforge/rapier3d-compat/-/rapier3d-compat-0.12.0.tgz",
      "integrity": "sha512-uekIGetywIgopfD97oDL5PfeezkFpNhwlzlaEYNOA0N6ghdsOvh/HYjSMek5Q2O1PYvRSDFcqFVJl4r4ZBwOow=="
    },
    "remove": []
  },
  {
    "path": "node_modules/@hookform/resolvers",
    "reviewedSha256": "01e50f0e5c1e31b12f527e6d63dfe9547e78e8a8eff8b94cb2f4e4ac8638bfaf",
    "priorFields": {
      "version": "7.0.22",
      "resolved": "https://registry.npmjs.org/@hookform/resolvers/-/resolvers-7.0.22.tgz",
      "integrity": "sha512-Wmto+c1F6cpP1NUfGImUqFczpZDvUgpoE7HHXTNDfWVLheLFcoEiXfqC3OQ5YCXyYrBY9I1Sv/N/RXNNTfjCHg==",
      "peerDependencies": {
        "@standard-schema/spec": "^1.0.0",
        "@vinejs/vine": "^2.0.0 || ^3.0.0 || ^4.0.0",
        "ajv": "^8.12.0",
        "ajv-errors": "^3.0.0",
        "ajv-formats": "^2.1.1 || ^3.0.0",
        "arktype": "^2.0.0 || ^3.0.0",
        "ata-validator": "^1.23.0",
        "class-transformer": ">=0.4.0",
        "class-validator": ">=0.12.0",
        "computed-types": "^1.0.0",
        "effect": "^4.0.0",
        "fluentvalidation-ts": "^3.0.0 || ^4.0.0 || ^5.0.0",
        "fp-ts": "^2.7.0",
        "io-ts": "^2.0.0",
        "joi": "^17.0.0 || ^18.0.0",
        "nope-validator": ">=0.12.0",
        "react-hook-form": "^7.55.0",
        "superstruct": ">=0.12.0",
        "typanion": "^3.3.2",
        "typebox": "^1.0.0",
        "valibot": ">=0.31.0 || ^1.0.0-beta.4 || ^1.0.0-rc",
        "vest": ">=6.0.0",
        "yup": "^1.0.0",
        "zod": "^3.25.0 || ^4.0.0"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-accordion",
    "reviewedSha256": "8711c05bb933061faf6ce0259c380d85a687307351ce4c6a2c5bc00d5b663a56",
    "priorFields": {
      "version": "1.3.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-accordion/-/react-accordion-1.3.6.tgz",
      "integrity": "sha512-sr888xQnzD+3BXqN2CUt6V6KneokfDZey9ecRNGv8SIjOfRyqCQg4R3YJHZEoR4qH3RZIxkGf2WJg//1bF2rOw==",
      "dependencies": {
        "@radix-ui/react-collapsible": "1.2.6",
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-alert-dialog",
    "reviewedSha256": "9f1390c3dc48bf881a7253a3a5d7115ca4be166006c6c175d0a4696574861f64",
    "priorFields": {
      "version": "1.2.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-alert-dialog/-/react-alert-dialog-1.2.6.tgz",
      "integrity": "sha512-u43nxNisAs5dbtetVpgw5U9FCq3Qq7Bi1nBKkn6MvZanqqpevdTaqXbuthwqhMV4WVtsTuSEm3mlS0W8kRXptA==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-dialog": "1.3.6",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-arrow",
    "reviewedSha256": "838fa847dc4ab9b7ec7062155ecdb5d13efed64c8db8c7fa06b732acc26530ec",
    "priorFields": {
      "version": "1.1.21",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-arrow/-/react-arrow-1.1.21.tgz",
      "integrity": "sha512-c6oXHZAo/BTr0sqR/+pdaBjyH1Bf7vtEpoviJBIrZSyhO20Mm+C7r4mxSh67cJW8kDS6DMMdVmOZap1FYAh2dg==",
      "dependencies": {
        "@radix-ui/react-primitive": "2.2.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-aspect-ratio",
    "reviewedSha256": "f49871c5d7b21f26346daf6f80bc8b329faf366dea38f26ea7c21af063e60df6",
    "priorFields": {
      "version": "1.2.4",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-aspect-ratio/-/react-aspect-ratio-1.2.4.tgz",
      "integrity": "sha512-aHimhGWC4KQqF6uslKKI1mRoc2PLVsTDZk/qDZEvICwmoo5/b9Fhho6ZXV2cLRtSnr15BCFfEN/h9jP0k90ZQg==",
      "dependencies": {
        "@radix-ui/react-primitive": "2.2.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-avatar",
    "reviewedSha256": "8fe44c80476a2c9deeb5ed5da65857c19e5453f265ed91a64df53d555e238c4d",
    "priorFields": {
      "version": "1.3.5",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-avatar/-/react-avatar-1.3.5.tgz",
      "integrity": "sha512-H09DBOQQFZ3DpnlHwa2XlulBcnujxS7ttwGcnuajA1YtlrwdxeDYMPfkxOrMw/3lpRvYG7OA7W6OINKmIpISrw==",
      "dependencies": {
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-is-hydrated": "0.1.5",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-checkbox",
    "reviewedSha256": "23978efef29625e8d4d35572cf9efe585e6b1d8ca3d23ccddc6027ce917c9931",
    "priorFields": {
      "version": "1.4.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-checkbox/-/react-checkbox-1.4.6.tgz",
      "integrity": "sha512-MwS4x/8INXsamsEZ9wTf2N/eGGi8hctgXm0e1CuJOqSHwHFvBv/ddAGihK3FH4yEsqPyYwARs9e/z3Fho+jF6g==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-is-hydrated": "0.1.5",
        "@radix-ui/react-use-size": "1.1.8",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-collapsible",
    "reviewedSha256": "55e2353bc73c34263168f6576333ab24647fe42e3dd4bd0349bfa08b7193fb65",
    "priorFields": {
      "version": "1.2.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-collapsible/-/react-collapsible-1.2.6.tgz",
      "integrity": "sha512-dAt/1INMvmaWmz5he7nPycozyKodNjAdu/2H/Dt0Li758Qbe0sMzgzMuuBL+YJvLlzMohvXgaXGv5UHwzKijSg==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-collection",
    "reviewedSha256": "7f7a38d17050863c240ddbfdb955964ad71de033502115b1e1fd883d027c2f88",
    "priorFields": {
      "version": "1.2.4",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-collection/-/react-collection-1.2.4.tgz",
      "integrity": "sha512-bBU82C4p/W2L7+Cvd7oNfphJkEH10+4VrvEUfCdeBUz30uKkSd/H76wfv5+o0433Pgd0LEgU9EBsDGcaLk6ijA==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-context-menu",
    "reviewedSha256": "c49b6738fa28f03bba6d670f3e56ea5231995c2809971f69aae89b8ee435ab02",
    "priorFields": {
      "version": "2.5.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-context-menu/-/react-context-menu-2.5.1.tgz",
      "integrity": "sha512-hp9npArJS4AY7zAhXMxgtTl5+UBXNtFGlDqdzFC7xQXFDTYKfuA9Ges3/TRj/0NdgXBnCsQZ8FmoCgcvZJ3QCQ==",
      "dependencies": {
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-menu": "2.3.1",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-dialog",
    "reviewedSha256": "0752e2f1667e2968c6978c16beb7765976bfd06df3b6679253586a05a2f750eb",
    "priorFields": {
      "version": "1.3.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-dialog/-/react-dialog-1.3.6.tgz",
      "integrity": "sha512-TzzD9er3xGCCce4vVpupgaNryoYiO3NleGyfcnzhmdxIyXas3Yk5Cvl4FNYv8eaiX+aNJAl0eWCFICI3R8XwZQ==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-focus-guards": "1.2.2",
        "@radix-ui/react-focus-scope": "1.3.5",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6",
        "react-remove-scroll": "^2.7.2"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-dismissable-layer",
    "reviewedSha256": "f953ff45c4c4010360234b0dd003d72559f69b34e1adae6ac54940efdb5fbe49",
    "priorFields": {
      "version": "1.2.5",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-dismissable-layer/-/react-dismissable-layer-1.2.5.tgz",
      "integrity": "sha512-Q4LG673Wt4BcilAPGr4HHNEwCqNkcnDkXc+IVgjdpTsM/bCrG83fsuk4yzglK9PaPcVPxsrFr163tyDfMGu+LQ==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-effect-event": "0.0.7",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-dropdown-menu",
    "reviewedSha256": "42db1bfe5f6a5cec6ca582d6742546e5aa1037e8b4dd9c1096824155821369e9",
    "priorFields": {
      "version": "2.3.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-dropdown-menu/-/react-dropdown-menu-2.3.1.tgz",
      "integrity": "sha512-fNcFaVT44qGHa7hI2TMCBX5Q2IKOKRxCmk/MmD96FtXEopu/Rqc2uzLUYqPJyyAvHPRlFIiFlraXpwj+g7sUFg==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-menu": "2.3.1",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-focus-guards",
    "reviewedSha256": "45c4f52176a2d15d2be5cac5ad1093e357cbbbf61eade5e78a8c351b8a423a11",
    "priorFields": {
      "version": "1.2.2",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-focus-guards/-/react-focus-guards-1.2.2.tgz",
      "integrity": "sha512-/OofybH0EeMGXMFMOF1dElj0SRIbCJjq54MsGXSAIjDjvUWoLbdlK6bCu4CtXeNlDvOgEoyfY13FskmyQBS3mQ=="
    },
    "remove": [
      "dependencies"
    ]
  },
  {
    "path": "node_modules/@radix-ui/react-focus-scope",
    "reviewedSha256": "a1adc3e78d664efd1bf008d906bb76f29788780effd582de81db6a40104d1eb6",
    "priorFields": {
      "version": "1.3.5",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-focus-scope/-/react-focus-scope-1.3.5.tgz",
      "integrity": "sha512-8YKssllBSV60M1HafU2hVePPsoJs1P3Mi4mgGHVYGNYNRH0TG3ff+0/xTC1DysvOJLxAdPqX9QadoS80LYHkGg==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-callback-ref": "1.1.7"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-hover-card",
    "reviewedSha256": "0eb9b3d4e0fabbb2edd24c50efd8606034c0f7c030e137eeb74f2e8bea0ea8f5",
    "priorFields": {
      "version": "1.3.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-hover-card/-/react-hover-card-1.3.1.tgz",
      "integrity": "sha512-hCbjy1T+nIGcNuI93YOSbPqq5BewWsduoQlmMFPEmSEL4ssAEZwKkpu0ipWzQ/fLmRB9N75TeKaz1gFq7YU50g==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-focus-scope": "1.3.5",
        "@radix-ui/react-popper": "1.5.1",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-id",
    "reviewedSha256": "6af3b1036fe893c0000f572cbc1637a6dbf6895a9e2561bac118ed827995bbdd",
    "priorFields": {
      "version": "1.1.7",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-id/-/react-id-1.1.7.tgz",
      "integrity": "sha512-ICEg/x/GDpc8SP9eG2ToFr9Ah9FWP6hUUwdmFwV4Hal+ZThoC5jjfruWMt17T9RJXnRxDajoJKR+D+f/xplgkQ==",
      "dependencies": {
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-label",
    "reviewedSha256": "80a64fae73baaeac2a5d18752b42522bc5904b33235eed99e2c2a2d345ea0f79",
    "priorFields": {
      "version": "2.1.21",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-label/-/react-label-2.1.21.tgz",
      "integrity": "sha512-xOn9VzovM7/5qW5oC7s3T9c+RymLdMfCIdPJn3PSZwuBowVTz0nt9z3BwqmqFtU2qroxHq2E2Le38SXX1b7QAg==",
      "dependencies": {
        "@radix-ui/react-primitive": "2.2.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-menu",
    "reviewedSha256": "03d49e4bd31cef84bc91d2125e8bdf8df65db965810882fe5f6aeca391872dbc",
    "priorFields": {
      "version": "2.3.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-menu/-/react-menu-2.3.1.tgz",
      "integrity": "sha512-46hgPwJ0lufr0V9/mTgcMSiFiI0gQo6Ofga0KiuuM9MnJKdpJtf9vO3rpNYwXfMs+NhHDgHOB9upAs3JUlJr7A==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-focus-guards": "1.2.2",
        "@radix-ui/react-focus-scope": "1.3.5",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-popper": "1.5.1",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-roving-focus": "1.2.6",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/utils": "0.0.6",
        "react-remove-scroll": "^2.7.2"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-menubar",
    "reviewedSha256": "b914d9fd745262b808c1432a1ec0d5f4cf6d5b7007a9f16b803363ef30984baf",
    "priorFields": {
      "version": "1.3.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-menubar/-/react-menubar-1.3.1.tgz",
      "integrity": "sha512-n9ZmH1nIP4oVknk/X92bPtWPcXxUeqZiYZhDemhd4hE9nl9IQhgX2QvCiB0nGwmc5EU3LGZRok8bgd2KDNPI3Q==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-menu": "2.3.1",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-roving-focus": "1.2.6",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-navigation-menu",
    "reviewedSha256": "da008a7ff9535e3f0d51ae216381fbfb02345114394e0b286ec0a3cd014dedb8",
    "priorFields": {
      "version": "1.4.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-navigation-menu/-/react-navigation-menu-1.4.6.tgz",
      "integrity": "sha512-s92Naq05AV/hy9IGpef9Qng5M9mheHMt5rwPwAEM9cQIW4hxUF5oyVsizLyd2t1WSd/G/uugEiKWuW+uoqu/wg==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/react-use-previous": "1.1.6",
        "@radix-ui/react-visually-hidden": "1.2.17",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-popover",
    "reviewedSha256": "3d8962e2de687308bb5e3c4ab88813056eed4b0f1634125997a52a2a0be0148e",
    "priorFields": {
      "version": "1.4.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-popover/-/react-popover-1.4.1.tgz",
      "integrity": "sha512-PZEfvWoi4lXmEDvZNyZbZmrJ1u32Eedn8731kNnU12Wz31KorYPwBm/97Ken/JHlbfKa7tcqW5gIc07lXi/zxg==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-focus-guards": "1.2.2",
        "@radix-ui/react-focus-scope": "1.3.5",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-popper": "1.5.1",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6",
        "react-remove-scroll": "^2.7.2"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-popper",
    "reviewedSha256": "0036e2cd1ec27532a44f2871240aa928f3e4b4ed0852104b7199146034498e04",
    "priorFields": {
      "version": "1.5.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-popper/-/react-popper-1.5.1.tgz",
      "integrity": "sha512-6UVn62ExmWWdZkbxzMQPnvAw4PYrePHVJJ9747FzDQfjsWuYP5nqV5z7czK02Ej05ubTk70ibHVyKoCuTlC8hg==",
      "dependencies": {
        "@floating-ui/react-dom": "^2.0.0",
        "@radix-ui/react-arrow": "1.1.21",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/react-use-size": "1.1.8",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-portal",
    "reviewedSha256": "ec79c3384bb5b7a864a350a90b76255d7ac3b4328c48f79e607ee868153d0dbe",
    "priorFields": {
      "version": "1.3.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-portal/-/react-portal-1.3.1.tgz",
      "integrity": "sha512-cIq0JTezhLbz8pOPZILOOHYEghGZeT0EntBIjI98Hn5UAWdut/ODQz2oV39qhmViYH8XYU6gJwy0jVdlQctTsQ==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-presence",
    "reviewedSha256": "7ef11e25429dbc9ee7550cc08a41cc9ed5dd5576fbf0d6af2db69c47c3edb466",
    "priorFields": {
      "version": "1.1.15",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-presence/-/react-presence-1.1.15.tgz",
      "integrity": "sha512-Dafy9Bwk5FunY//hhwzesMDEcxHJhih0I3JNNutxEmSUj60sm+J6nsxLB071LY34n0n9J+F5khxuLUU2VJ40MQ==",
      "dependencies": {
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-primitive",
    "reviewedSha256": "ece3afe2643a445ec4e1a86025074b87e5eeb801188ec038ecca6379571eb944",
    "priorFields": {
      "version": "2.2.4",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-primitive/-/react-primitive-2.2.4.tgz",
      "integrity": "sha512-Q5UwgP/iJhukWCtm4w2X7TdpecryJe8cEybAFf3bceXZX06sLECO21ekOeZJlFsVEE5lKC3p8av8t/06nH+a8Q==",
      "dependencies": {
        "@radix-ui/react-slot": "1.5.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-progress",
    "reviewedSha256": "260c1a79d74b37c76b2ba037521b99cb39f64cc236af6a9b60ef32562723f258",
    "priorFields": {
      "version": "1.2.5",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-progress/-/react-progress-1.2.5.tgz",
      "integrity": "sha512-jP+ec9L87/ZCgj7oB5TyryznLDs6pXHIyl6l3xuzV9nbGEdJMP1SEFnIrSG++pcX1Q0Bs9aFjDp0CO+U9GybGw==",
      "dependencies": {
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-primitive": "2.2.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-radio-group",
    "reviewedSha256": "540922c0d6dd527d885455c130678bb9bd8acbe2d6ea62e545b9cb4f1808d542",
    "priorFields": {
      "version": "1.5.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-radio-group/-/react-radio-group-1.5.6.tgz",
      "integrity": "sha512-b0OHlgSMBqt6MMHvOXhFSKHAuVXEQRo/sc4BqrSIYNwnYk4w5H3a1tbEayo4P7R1kV6XPiUNC48qGRR678DyeQ==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-roving-focus": "1.2.6",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-is-hydrated": "0.1.5",
        "@radix-ui/react-use-size": "1.1.8",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-roving-focus",
    "reviewedSha256": "6b78184e165cda9b22aa1f29fb308bd47c7cd02527998003491205a808c65fcd",
    "priorFields": {
      "version": "1.2.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-roving-focus/-/react-roving-focus-1.2.6.tgz",
      "integrity": "sha512-Prt9aTGsmgtTnpx/K2i2kzjNIrn7S4FQJi/TqHkG9s8xxNXFEAKTH3tNkcK2zoww1avePFAYmKT8c9oukwhLlg==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-is-hydrated": "0.1.5",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-scroll-area",
    "reviewedSha256": "bf2572f63b93fda2e0c46d9f02c109acabd3c8770a151962ac8e815df93d8528",
    "priorFields": {
      "version": "1.4.5",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-scroll-area/-/react-scroll-area-1.4.5.tgz",
      "integrity": "sha512-F+f+PCBAiyC+BRl5wY8ku3UMniyMjwG5Rq+K7JzsGVxjzqu5GoT14YV2gIcxYqUI53mEy7aakN2YmvR6GwCrMg==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-select",
    "reviewedSha256": "b4f03ed63a751ead440267e4908ca91045a77280a3fe9bfd4ddfad25737491c3",
    "priorFields": {
      "version": "2.5.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-select/-/react-select-2.5.1.tgz",
      "integrity": "sha512-TaIRuKAeXdW48Hzgpqlfm5SWL7aL009d9S+CLlFYOSVk7B9T1SOFQENP+EtSo8uf54RKBDcy+BRY5lQb8plP5A==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-focus-guards": "1.2.2",
        "@radix-ui/react-focus-scope": "1.3.5",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-popper": "1.5.1",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/react-visually-hidden": "1.2.17",
        "@radix-ui/utils": "0.0.6",
        "react-remove-scroll": "^2.7.2"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-separator",
    "reviewedSha256": "6b81eba770039e3c0c3a2fccfe6f0d3ce62468274bbe4602b6718681f2c8d80f",
    "priorFields": {
      "version": "1.2.4",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-separator/-/react-separator-1.2.4.tgz",
      "integrity": "sha512-Qjw1TiSmmgpUg5Z5SecaUsH/Z80QgTPvqWq/ocLdluSlfnWkE7elXXCzzPV5pidl6cOKLZEunMHPC5b1ifNOkQ==",
      "dependencies": {
        "@radix-ui/react-primitive": "2.2.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-slider",
    "reviewedSha256": "8bd2b697700177336d59f00e926a0bab2b47844740280197a23005f98454ea1e",
    "priorFields": {
      "version": "1.7.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-slider/-/react-slider-1.7.1.tgz",
      "integrity": "sha512-g/Lkp8J2B+DLEkMEJVze0jTlrQyY8VFjLSPrSimaJ5ULDJKKmPZIYhFUCTdYKmcWdayc1YqebRrOJ5cVKCAspQ==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/react-use-size": "1.1.8",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-slot",
    "reviewedSha256": "45df1d1e2bd80234165fd62ea924ca4d60e8147b44a60c5722fe1e47d9f08717",
    "priorFields": {
      "version": "1.5.4",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-slot/-/react-slot-1.5.4.tgz",
      "integrity": "sha512-S6syyy1ZBPCbkySPhdIPZ+3KrtQbghub6CE8tqioQr91yp7plc14vmv3tz28JPQrVk1mMxu24ypfFQCT5u1tIg==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-switch",
    "reviewedSha256": "9e4ad4e5d8a7753447438007119ed6a3496b149aa1677077be0d2897331a6069",
    "priorFields": {
      "version": "1.4.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-switch/-/react-switch-1.4.6.tgz",
      "integrity": "sha512-nfcp9o7Ov4ExMgt3rD7ot9eOjDsny6f968817S2FNYgAoh9WNYVEcVSIilOVl4pUXOC/raWu7Egp4uZ9dMYQ0Q==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-is-hydrated": "0.1.5",
        "@radix-ui/react-use-size": "1.1.8",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-tabs",
    "reviewedSha256": "7a852617a16301ec8fa3b14feaccb9d8e924e42783538a3890816c8c150d4977",
    "priorFields": {
      "version": "1.2.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-tabs/-/react-tabs-1.2.6.tgz",
      "integrity": "sha512-1PpxGhM5tZ6dJqG658CvoYdNOq+wv3FGG7H3s+n/sFbYomfx+0roytuVkRhAosR6FLtp6nUXtc7VzF+Ur0LadA==",
      "dependencies": {
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-roving-focus": "1.2.6",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-toast",
    "reviewedSha256": "07dfe82818d9aec6e364369c22dc5f5b390a50245bbd013a2e8eb6c114ca8e5c",
    "priorFields": {
      "version": "1.3.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-toast/-/react-toast-1.3.6.tgz",
      "integrity": "sha512-gJXV6AJzMTcvSWdI2TinssIdiaEEOZ+cUaekZ5/g2zyxdI4cu3yteYuZDcwiUVpa86VbT83Jmos8dzAtBptluw==",
      "dependencies": {
        "@radix-ui/react-collection": "1.2.4",
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-callback-ref": "1.1.7",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/react-visually-hidden": "1.2.17",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-toggle",
    "reviewedSha256": "48a1a34d8ab6642d4a288ec1f86c733d868cde9e630c6f929a8d5629f3ce0bd8",
    "priorFields": {
      "version": "1.2.5",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-toggle/-/react-toggle-1.2.5.tgz",
      "integrity": "sha512-gAoK62i0kT9UUw0biRjH4qCY542A4Drd4Q0/Ekl22HEqiRZKe/FpVg4mR5Tflpkb0AbqFFpqPtaDdwTpZrjfPQ==",
      "dependencies": {
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-toggle-group",
    "reviewedSha256": "4988a30dbc8f9259644202600b6cff34732250ada0468dc11d3d1046071a980c",
    "priorFields": {
      "version": "1.2.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-toggle-group/-/react-toggle-group-1.2.6.tgz",
      "integrity": "sha512-Wczn2pRnrhJQqXGUdT/tyAfRGyge0OWe5NN6V1iA4KqLiWDLwlUujPAW/AB4V5+g6WQB/dHquPfmcxb0dhTz7w==",
      "dependencies": {
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-direction": "1.2.2",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-roving-focus": "1.2.6",
        "@radix-ui/react-toggle": "1.2.5",
        "@radix-ui/react-use-controllable-state": "1.3.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-tooltip",
    "reviewedSha256": "b74f181862522dee3babe5bb4107b57f1d761cb69e6ed1b58a8dd09282c5b9de",
    "priorFields": {
      "version": "1.5.1",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-tooltip/-/react-tooltip-1.5.1.tgz",
      "integrity": "sha512-5Q4tktA/+8mIxUYuU786AA5kqX3ZDxR4+yMy9GrC2FOSh8O+AIKmybFA4AKE+YYto3dpvRXrz4ag5uPAKe92OA==",
      "dependencies": {
        "@radix-ui/react-compose-refs": "1.1.7",
        "@radix-ui/react-context": "1.3.2",
        "@radix-ui/react-dismissable-layer": "1.2.5",
        "@radix-ui/react-focus-scope": "1.3.5",
        "@radix-ui/react-id": "1.1.7",
        "@radix-ui/react-popper": "1.5.1",
        "@radix-ui/react-portal": "1.3.1",
        "@radix-ui/react-presence": "1.1.15",
        "@radix-ui/react-primitive": "2.2.4",
        "@radix-ui/react-slot": "1.5.4",
        "@radix-ui/react-use-controllable-state": "1.3.4",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/react-visually-hidden": "1.2.17",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-use-callback-ref",
    "reviewedSha256": "2e17c939643782a0cca8a0847303aa31088d8516056a1995c6b386d87e2eaf3d",
    "priorFields": {
      "version": "1.1.7",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-use-callback-ref/-/react-use-callback-ref-1.1.7.tgz",
      "integrity": "sha512-wu6l4yZ2EFm4UVmBs0yD2yYsvT1n/cOV2t3RBO72qO76DsQOJFobsAGA1yocMN4dYPTvm6Qr6FR2aiu+uxl4Tg==",
      "dependencies": {
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-use-controllable-state",
    "reviewedSha256": "d54cf6347cf984b5ef4f21a1988af32c780dbff203e7a02af400d23e44df9502",
    "priorFields": {
      "version": "1.3.4",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-use-controllable-state/-/react-use-controllable-state-1.3.4.tgz",
      "integrity": "sha512-XdX6TtG8LuSpRZ75rYPGA4TYsbzLumT6pmyc7TF3Bv8CroWeYpeYRoVWCx+MzzGn1RHp4h0kV6xkfCVle1zHmw==",
      "dependencies": {
        "@radix-ui/react-use-effect-event": "0.0.7",
        "@radix-ui/react-use-layout-effect": "1.1.6",
        "@radix-ui/utils": "0.0.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-use-effect-event",
    "reviewedSha256": "473f0382992b6cf21a7d9507749463d93b14a2021b9a9a3b4670806cbb30fa50",
    "priorFields": {
      "version": "0.0.7",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-use-effect-event/-/react-use-effect-event-0.0.7.tgz",
      "integrity": "sha512-ucPbzze8BOWZrh+N1HvqRcBpW5YfL3msKyiySJErjAhPV1AwjyxTDlK27TymXoiSDlQ/AoHGUmDwMTjo6gGQdw==",
      "dependencies": {
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-use-layout-effect",
    "reviewedSha256": "53e009eba849af98e9efb6650bec5986350171cc09a25fd41cb920e7c7592500",
    "priorFields": {
      "version": "1.1.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-use-layout-effect/-/react-use-layout-effect-1.1.6.tgz",
      "integrity": "sha512-mnR6QNdzRgmbQdGUqsX87EfKC+4xYwrOJcRNAJB8P4GrNOPBovLC+0RNqYCsKY9wVy2UklIL+dnqR9g3WBEMDQ=="
    },
    "remove": [
      "dependencies"
    ]
  },
  {
    "path": "node_modules/@radix-ui/react-use-size",
    "reviewedSha256": "8aba3785fcfa933c4e586cfc141272a9ddee0e5b16b073c1b23c14b3b26bdc9d",
    "priorFields": {
      "version": "1.1.8",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-use-size/-/react-use-size-1.1.8.tgz",
      "integrity": "sha512-m2AI3hhM5egcAyoMFwkOGpgeUGzpdqbrNPo+dSIaY7sB2XL2UzVkkdGCiYMNmFduc1q2sotfZLxvz+b1QHLj0Q==",
      "dependencies": {
        "@radix-ui/react-use-layout-effect": "1.1.6"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/react-visually-hidden",
    "reviewedSha256": "9972561b61a9af5d37338c6969e260f21fd528326f46b3340ba2de8bbe5e50f2",
    "priorFields": {
      "version": "1.2.17",
      "resolved": "https://registry.npmjs.org/@radix-ui/react-visually-hidden/-/react-visually-hidden-1.2.17.tgz",
      "integrity": "sha512-U5sFobiuQUcndjgn4yUG6uanqRBPcl4e/ElXXVC+bnwIl+Fdml8eUiXjuD/IJNIkj5xTT0Ex8IG65N30mGuXzg==",
      "dependencies": {
        "@radix-ui/react-primitive": "2.2.4"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@radix-ui/utils",
    "reviewedSha256": "c1bc01f8fa0e30b70f0fd7b7cfe95a4c3b8944b98285a9569c5920922b2b9c92",
    "priorFields": {
      "version": "0.0.6",
      "resolved": "https://registry.npmjs.org/@radix-ui/utils/-/utils-0.0.6.tgz",
      "integrity": "sha512-gfiIWTTtCgsc9NdT89uJy7FVFpWQrmDUkhM1sPrT4t3EXuNTUzUH7g2HoLm3VH8IMOFoBCQ6E5bM8UMtIl+vzQ=="
    },
    "remove": []
  },
  {
    "path": "node_modules/@tanstack/query-core",
    "reviewedSha256": "db5e15fd602dfa4eb87b4cc65044be7f4a11a94c57008b51d7c19a0fedcbb66d",
    "priorFields": {
      "version": "5.108.8",
      "resolved": "https://registry.npmjs.org/@tanstack/query-core/-/query-core-5.108.8.tgz",
      "integrity": "sha512-oApytzRNEEVTo+dA+a0vWyhFyQ5ohCo/4en6mSbm6pAdfB1jt2UAlIndfQXdaIyiup9RC8c5kd7UoRzQqQWUkQ=="
    },
    "remove": []
  },
  {
    "path": "node_modules/@tanstack/react-query",
    "reviewedSha256": "428b8080aa6cf97d340fef1e89e1a38db3d76abd45ddb7ddccc137b06d7932a7",
    "priorFields": {
      "version": "5.108.8",
      "resolved": "https://registry.npmjs.org/@tanstack/react-query/-/react-query-5.108.8.tgz",
      "integrity": "sha512-SR6awJE2mGumbo3n2qRa77YNYkMAczyeuDPuHPhnXGZNb5V48zEz2w2i9Lk9vXFwqNU6IAuOnkSGC8ytft5erg==",
      "dependencies": {
        "@tanstack/query-core": "5.108.8"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@tanstack/react-table",
    "reviewedSha256": "50dea90c5a8a270243f09c722d59ef5bdb3ec6d76756f7ca9b2afdda399278a3",
    "priorFields": {
      "version": "9.3.1",
      "resolved": "https://registry.npmjs.org/@tanstack/react-table/-/react-table-9.3.1.tgz",
      "integrity": "sha512-E6Ya5TnY6EaGyZYIUqig/29Lr/gJSAubQkLJFqiWkUl5nRCr0Xr9hvJot+NiRTtG+TzGxHTiqUW3bnLtQxlHug==",
      "dependencies": {
        "@tanstack/react-store": "^0.11.2",
        "@tanstack/table-core": "9.3.1"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@tanstack/table-core",
    "reviewedSha256": "186d8b4c32e6b72c117130c952b6267365515a632b09dfe2928e2b238ea966ce",
    "priorFields": {
      "version": "9.3.1",
      "resolved": "https://registry.npmjs.org/@tanstack/table-core/-/table-core-9.3.1.tgz",
      "integrity": "sha512-zQvlxSNi2qGM3L4jh85Z6hqMfdIR5qOfD9KHOU32nuKFJGN0RlJ7UvV1lsPb1fPVhpFYI0VP3jJGxLdLDpTKjQ==",
      "dependencies": {
        "@tanstack/store": "^0.11.2"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/@types/three",
    "reviewedSha256": "068afef909acfc446db02a774ae47896df2fdfad0fddf250317beb455e1bdee2",
    "priorFields": {
      "version": "0.187.0",
      "resolved": "https://registry.npmjs.org/@types/three/-/three-0.187.0.tgz",
      "integrity": "sha512-v+vKNarUtk4n2QRZ4+CN5ygMM0ARUjXjIQl0R/unMUfmStFeVqGbgqarbrpoGTXRZoulSH16ePrVJVxPJEbMUA==",
      "dependencies": {
        "@dimforge/rapier3d-compat": "~0.12.0",
        "@tweenjs/tween.js": "~23.1.3",
        "@types/stats.js": "*",
        "@types/webxr": ">=0.5.17",
        "fflate": "~0.8.3",
        "meshoptimizer": "~1.1.1"
      }
    },
    "remove": []
  },
  {
    "path": "node_modules/lucide-react",
    "reviewedSha256": "19997bac5380fed3d1ae2a6049903e874375c127603d7735493a1a6ac05bbce2",
    "priorFields": {
      "version": "1.94.0",
      "resolved": "https://registry.npmjs.org/lucide-react/-/lucide-react-1.94.0.tgz",
      "integrity": "sha512-24k8ZpNKUwjFWDVjNwywaE6Do7tWZNidqAk2oRWxvRd8u6xVOnmrcqUHpnwAJey76Kv3HHGZb0F/doLvuunJSQ=="
    },
    "remove": []
  },
  {
    "path": "node_modules/next-intl",
    "reviewedSha256": "d444f72b315538fb51e5467d6218dd3eae6b900d95a97ca4af37df2b42d734d2",
    "priorFields": {
      "version": "4.17.4",
      "resolved": "https://registry.npmjs.org/next-intl/-/next-intl-4.17.4.tgz",
      "integrity": "sha512-JgC3W+ll4/zdQoHY/J9V1AE2Wkj4wc9vFxJPKzG0I4ZP8UG1bUfu9/ghLYrIpGJU5jptNIvbtCRv9YAVZY/4kQ=="
    },
    "remove": []
  },
  {
    "path": "node_modules/react-hook-form",
    "reviewedSha256": "3873b3c299cad47f9c363ebb3ca61882323c43dde6d659ee71557cb94af72cbc",
    "priorFields": {
      "version": "7.93.0",
      "resolved": "https://registry.npmjs.org/react-hook-form/-/react-hook-form-7.93.0.tgz",
      "integrity": "sha512-2SOCGeOwo6l9e9ztFj43WaqfxHYmum0hPtESqbfLxMJVdcDtHk6SU0Jp5ErBDNYilCO6hRJeMu79cqZuMQAhsA=="
    },
    "remove": []
  },
  {
    "path": "node_modules/react-resizable-panels",
    "reviewedSha256": "a7971dc372f4d54a17adf144ad95aa032945d47d27b2f555046d362094936c4b",
    "priorFields": {
      "version": "4.27.5",
      "resolved": "https://registry.npmjs.org/react-resizable-panels/-/react-resizable-panels-4.27.5.tgz",
      "integrity": "sha512-XZ0xHXUgs6DKxnRbcadH5NU8E973mOKn4GK816E3WWRWj3ldKgPJ7cWqhLzuDfVrgsj0lirhkm9S1DrbMk53Lw=="
    },
    "remove": []
  },
  {
    "path": "node_modules/three",
    "reviewedSha256": "44821d050d1245858db45e51e72f34a24a191a9fb1f38fc993c706ecf4ef3ad6",
    "priorFields": {
      "version": "0.187.0",
      "resolved": "https://registry.npmjs.org/three/-/three-0.187.0.tgz",
      "integrity": "sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA=="
    },
    "remove": []
  },
  {
    "path": "node_modules/ws",
    "reviewedSha256": "cd6dc168e0c05f123d34cbb995f4054eed55906e381a52e5a433ffea954c0033",
    "priorFields": {
      "version": "8.23.3",
      "resolved": "https://registry.npmjs.org/ws/-/ws-8.23.3.tgz",
      "integrity": "sha512-ezVYJPCegmCKBHT601xMRCmEkPIfkpOPwDjbAtrqG2JTYl5BlJgC5EUDoHRCq81oSMoqA0Tr0S4pns1xtL+PSg=="
    },
    "remove": []
  },
  {
    "path": "node_modules/zustand",
    "reviewedSha256": "3055fd30c380c6e884a596fa4d3684b9a74a1c5eb225ef3b1321fb73510549a5",
    "priorFields": {
      "version": "5.1.0",
      "resolved": "https://registry.npmjs.org/zustand/-/zustand-5.1.0.tgz",
      "integrity": "sha512-ciJZlP48M1PTQbVQq81CGVFxHTLpZNrFjKqwjtCU34AWuXTZT/jrF3p9+fI84Cf1eSCMLapxqBy/SNTfwOBuqA=="
    },
    "remove": []
  }
];
export function reverseReviewedDependency206Lock(text:string):string{
 assert.equal(sha(text),SL02_DEP206_SHA256,"Unreviewed current dependency lock change");
 assert.equal(blob(text),reviewedBlob,"Reviewed #206 lock Git blob changed");
 const lock=JSON.parse(text) as {packages:Record<string,Record<string,unknown>>};
 assert.equal(JSON.stringify(lock,null,2)+"\n",text,"Reviewed lock serialization changed");
 const paths=Object.keys(lock.packages);
 assert.equal(paths.length,981,"Unexpected reviewed package-key count");
 assert.equal(changes.length,61,"Unexpected reviewed dependency change count");
 assert.equal(new Set(changes.map(c=>c.path)).size,changes.length,"Duplicate dependency reversal path");
 for(const change of changes){
  assert.ok(Object.hasOwn(lock.packages,change.path),"Reviewed dependency entry missing");
  assert.equal(sha(JSON.stringify(lock.packages[change.path])),change.reviewedSha256,"Reviewed dependency entry changed");
  const entry=lock.packages[change.path];
  for(const field of change.remove){assert.ok(Object.hasOwn(entry,field));delete entry[field];}
  for(const [field,value] of Object.entries(change.priorFields)){assert.ok(Object.hasOwn(entry,field));entry[field]=value;}
 }
 assert.deepEqual(Object.keys(lock.packages),paths,"Dependency reversal changed package-key order");
 const restored=JSON.stringify(lock,null,2)+"\n";
 assert.equal(sha(restored),PRE_DEP206_J5_SHA256,"#206 lock must reverse to exact J5 SHA");
 assert.equal(blob(restored),previousBlob,"#206 lock must reverse to exact J5 Git blob");
 return restored;
}
