FROM axllent/mailpit:v1.35.1@sha256:1f1a10999bb1ff72519f4d2693b1e08d878dd90f3beeb6abb5ecf1889f960721 AS source

FROM scratch
COPY --from=source /mailpit /mailpit
USER 10001:10001
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s CMD ["/mailpit", "readyz"]
ENTRYPOINT ["/mailpit"]
