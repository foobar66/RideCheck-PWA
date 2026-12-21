     try {
       if (localStorage.getItem("ridecheck_theme_v1") === "light") {
         document.documentElement.dataset.theme = "light";
         document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#c3cdd9");
       }
     } catch (_) {}
