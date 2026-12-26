     try {
       if (localStorage.getItem("ridecheck_theme_v1") === "light") {
         document.documentElement.dataset.theme = "light";
         document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#a9b6c7");
       }
     } catch (_) {}
